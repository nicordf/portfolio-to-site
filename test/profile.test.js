import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { importBehanceProfile, inspectBehanceProfile, isBehanceProfileUrl, parseBehanceProfile } from '../src/index.js'

function profilePage({ projects, cursor = null, hasMore = false }) {
  return `<!doctype html><script id="beconfig-store_state" type="application/json">${JSON.stringify({
    profile: {
      activeSection: {
        work: {
          profileProjects: projects,
          cursor,
          hasMore,
          user: {
            username: 'sampleartist',
            displayName: 'Sample Artist',
            url: 'https://www.behance.net/sampleartist',
          },
        },
      },
    },
  })}</script>`
}

function project(id, overrides = {}) {
  return {
    id,
    name: `Project ${id}`,
    slug: `project-${id}`,
    url: `https://www.behance.net/gallery/${id}/project-${id}`,
    publishStatus: 'PUBLISHED',
    privacyLevel: 'PUBLIC',
    isPrivate: false,
    premium: 0,
    hasMatureContent: false,
    isFlagged: false,
    owners: [{ username: 'sampleartist', displayName: 'Sample Artist', url: 'https://www.behance.net/sampleartist' }],
    covers: { allAvailable: [{ url: `https://example.com/${id}.jpg`, width: 808 }] },
    ...overrides,
  }
}

test('recognizes public Behance profile URLs without confusing gallery routes', () => {
  assert.equal(isBehanceProfileUrl('https://www.behance.net/sampleartist'), true)
  assert.equal(isBehanceProfileUrl('https://behance.net/sampleartist/projects'), true)
  assert.equal(isBehanceProfileUrl('https://www.behance.net/gallery/123/example'), false)
  assert.equal(isBehanceProfileUrl('https://example.com/sampleartist'), false)
})

test('parses public projects and records restricted projects separately', () => {
  const parsed = parseBehanceProfile(profilePage({
    projects: [
      project(1),
      project(2, { isPrivate: true, privacyLevel: 'PRIVATE' }),
      project(3, { premium: 1 }),
      project(4, { hasMatureContent: true }),
    ],
  }), 'https://www.behance.net/sampleartist')
  assert.deepEqual(parsed.projects.map(entry => entry.id), ['1'])
  assert.deepEqual(parsed.skipped.map(entry => entry.reason), ['private', 'premium-only', 'mature-content gate'])
  assert.equal(parsed.profile.displayName, 'Sample Artist')
})

test('discovers every public profile page through normal after cursor URLs', async () => {
  const requested = []
  const pages = [
    profilePage({ projects: [project(1), project(2)], cursor: 'Mg==', hasMore: true }),
    profilePage({ projects: [project(2), project(3)], hasMore: false }),
  ]
  const result = await inspectBehanceProfile('https://behance.net/sampleartist/projects', {
    async fetchPage(url) {
      requested.push(url)
      return { html: pages.shift(), finalUrl: url }
    },
    wait: async () => {},
  })
  assert.deepEqual(requested, [
    'https://www.behance.net/sampleartist',
    'https://www.behance.net/sampleartist?after=Mg%3D%3D',
  ])
  assert.deepEqual(result.projects.map(entry => entry.id), ['1', '2', '3'])
  assert.equal(result.pages, 2)
})

test('fails closed when pagination loops or exceeds the project cap', async () => {
  await assert.rejects(() => inspectBehanceProfile('https://www.behance.net/sampleartist', {
    async fetchPage(url) {
      return { html: profilePage({ projects: [project(1)], cursor: 'same', hasMore: true }), finalUrl: url }
    },
    wait: async () => {},
  }), /pagination stopped advancing/)

  await assert.rejects(() => inspectBehanceProfile('https://www.behance.net/sampleartist', {
    maxProjects: 1,
    async fetchPage(url) {
      return { html: profilePage({ projects: [project(1)], cursor: 'next', hasMore: true }), finalUrl: url }
    },
    wait: async () => {},
  }), /more than 1 public projects/)
})

test('batch import continues after a failure and resumes only unfinished projects', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'portfolio-profile-'))
  const output = join(directory, 'portfolio')
  const discovery = {
    profile: { username: 'sampleartist', displayName: 'Sample Artist', url: 'https://www.behance.net/sampleartist' },
    projects: [project(1), project(2), project(3)].map(entry => ({ id: String(entry.id), title: entry.name, slug: entry.slug, url: entry.url })),
    skipped: [],
    pages: 1,
  }
  const firstCalls = []
  try {
    const first = await importBehanceProfile('https://www.behance.net/sampleartist', {
      rightsConfirmed: true,
      write: true,
      outputDirectory: output,
      discover: async () => discovery,
      wait: async () => {},
      async importer(url, options) {
        const id = url.match(/gallery\/(\d+)/)[1]
        firstCalls.push(id)
        if (id === '2') throw new Error('fixture failure')
        await mkdir(options.outputDirectory)
        return { outputDirectory: options.outputDirectory }
      },
    })
    assert.deepEqual(firstCalls, ['1', '2', '3'])
    assert.equal(first.completed, 2)
    assert.equal(first.failed, 1)
    const firstManifest = JSON.parse(await readFile(join(output, 'portfolio-batch.json'), 'utf8'))
    assert.deepEqual(firstManifest.projects.map(entry => entry.status), ['completed', 'failed', 'completed'])

    const retryCalls = []
    const retry = await importBehanceProfile('https://www.behance.net/sampleartist', {
      rightsConfirmed: true,
      write: true,
      outputDirectory: output,
      discover: async () => discovery,
      wait: async () => {},
      async importer(url, options) {
        const id = url.match(/gallery\/(\d+)/)[1]
        retryCalls.push(id)
        await mkdir(options.outputDirectory)
        return { outputDirectory: options.outputDirectory }
      },
    })
    assert.deepEqual(retryCalls, ['2'])
    assert.equal(retry.completed, 1)
    assert.equal(retry.skippedExisting, 2)
    const finalManifest = JSON.parse(await readFile(join(output, 'portfolio-batch.json'), 'utf8'))
    assert.ok(finalManifest.projects.every(entry => entry.status === 'completed'))
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})

test('batch selection is explicit and existing unrelated folders are rejected', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'portfolio-profile-selection-'))
  const existing = join(directory, 'existing')
  const discovery = {
    profile: { username: 'sampleartist', displayName: 'Sample Artist', url: 'https://www.behance.net/sampleartist' },
    projects: [project(1), project(2)].map(entry => ({ id: String(entry.id), title: entry.name, slug: entry.slug, url: entry.url })),
    skipped: [],
    pages: 1,
  }
  try {
    const calls = []
    const result = await importBehanceProfile('https://www.behance.net/sampleartist', {
      rightsConfirmed: true,
      include: '2',
      discover: async () => discovery,
      wait: async () => {},
      async importer(url) {
        calls.push(url)
        return { outputDirectory: null }
      },
    })
    assert.equal(result.selected, 1)
    assert.match(calls[0], /gallery\/2/)

    await mkdir(existing)
    await assert.rejects(() => importBehanceProfile('https://www.behance.net/sampleartist', {
      rightsConfirmed: true,
      write: true,
      outputDirectory: existing,
      discover: async () => discovery,
    }), /not a Portfolio to Site batch/)
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})
