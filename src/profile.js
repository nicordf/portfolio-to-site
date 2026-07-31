import { access, mkdir, readFile, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { load } from 'cheerio'
import { fetchHtml } from './fetch.js'
import { importProject } from './import-project.js'
import { slugify } from './utils.js'

const DEFAULT_MAX_PROJECTS = 250
const MAX_PROJECTS = 500
const MAX_PROFILE_PAGES = 50
const PROFILE_PAGE_DELAY_MS = 500
const PROJECT_IMPORT_DELAY_MS = 750
const BATCH_MANIFEST = 'portfolio-batch.json'
const RESERVED_PROFILE_PATHS = new Set([
  'assets',
  'for-you',
  'gallery',
  'hire',
  'joblist',
  'search',
])

function sleep(milliseconds) {
  return new Promise(resolvePromise => setTimeout(resolvePromise, milliseconds))
}

function profileUrl(value) {
  let url
  try {
    url = new URL(value)
  } catch {
    throw new Error('Behance profile URL must use https://www.behance.net/<username>.')
  }
  if (url.protocol !== 'https:' || !['behance.net', 'www.behance.net'].includes(url.hostname.toLowerCase())) {
    throw new Error('Behance profile URL must use https://www.behance.net/<username>.')
  }
  const segments = url.pathname.split('/').filter(Boolean)
  if (segments.length === 2 && segments[1].toLowerCase() === 'projects') segments.pop()
  if (segments.length !== 1 || RESERVED_PROFILE_PATHS.has(segments[0].toLowerCase())) {
    throw new Error('Expected a Behance profile URL, such as https://www.behance.net/<username>.')
  }
  return `https://www.behance.net/${encodeURIComponent(decodeURIComponent(segments[0]))}`
}

export function isBehanceProfileUrl(value) {
  try {
    profileUrl(value)
    return true
  } catch {
    return false
  }
}

function coverUrl(project) {
  const covers = project?.covers?.allAvailable
  if (!Array.isArray(covers)) return null
  const ordered = covers
    .filter(cover => cover?.url)
    .sort((left, right) => (Number(right.width) || 0) - (Number(left.width) || 0))
  return ordered[0]?.url || null
}

function isPublicBehanceProjectUrl(value) {
  try {
    const url = new URL(value)
    return url.protocol === 'https:'
      && ['behance.net', 'www.behance.net'].includes(url.hostname.toLowerCase())
      && /^\/gallery\/\d+\/[^/]+\/?$/.test(url.pathname)
  } catch {
    return false
  }
}

function skipReason(project) {
  if (!project?.id || !isPublicBehanceProjectUrl(project?.url)) return 'missing a valid public Behance project ID or URL'
  if (project.isPrivate || project.privacyLevel && project.privacyLevel !== 'PUBLIC') return 'private'
  if (project.publishStatus && project.publishStatus !== 'PUBLISHED') return 'not published'
  if (project.premium) return 'premium-only'
  if (project.hasMatureContent) return 'mature-content gate'
  if (project.isFlagged || project.isAdminLocked) return 'restricted by Behance'
  if (project.isHiddenFromWorkTab) return 'hidden from the profile'
  return null
}

function publicProject(project) {
  return {
    id: String(project.id),
    title: String(project.name || project.slug || `Project ${project.id}`),
    slug: String(project.slug || slugify(project.name || project.id)),
    url: String(project.url),
    coverUrl: coverUrl(project),
    publishedOn: Number(project.publishedOn) || null,
    modifiedOn: Number(project.modifiedOn) || null,
    owners: Array.isArray(project.owners)
      ? project.owners.map(owner => ({
        username: owner?.username || null,
        displayName: owner?.displayName || null,
        url: owner?.url || null,
      }))
      : [],
  }
}

export function parseBehanceProfile(html, sourceUrl) {
  const $ = load(html)
  const stateText = $('#beconfig-store_state').html()
  if (!stateText) throw new Error('Behance profile data was not found. The profile may be unavailable or its markup may have changed.')

  let state
  try {
    state = JSON.parse(stateText)
  } catch {
    throw new Error('Behance profile data could not be read. Its markup may have changed.')
  }

  const work = state?.profile?.activeSection?.work
  const user = work?.user
  const rawProjects = Array.isArray(work?.profileProjects)
    ? work.profileProjects
    : work?.user?.profileProjects?.nodes
  if (!work || !user || !Array.isArray(rawProjects)) {
    throw new Error('This page does not expose a public Behance profile project list.')
  }

  const projects = []
  const skipped = []
  for (const project of rawProjects) {
    const reason = skipReason(project)
    if (reason) {
      skipped.push({
        id: project?.id ? String(project.id) : null,
        title: project?.name || project?.slug || 'Untitled project',
        reason,
      })
    } else {
      projects.push(publicProject(project))
    }
  }

  const cursor = work.cursor || work?.user?.profileProjects?.pageInfo?.endCursor || null
  const hasMore = Boolean(work.hasMore ?? work?.user?.profileProjects?.pageInfo?.hasNextPage)
  return {
    profile: {
      username: String(user.username || new URL(sourceUrl).pathname.split('/').filter(Boolean)[0] || ''),
      displayName: String(user.displayName || user.username || 'Behance profile'),
      url: profileUrl(user.url || sourceUrl),
    },
    projects,
    skipped,
    pageInfo: { cursor: cursor ? String(cursor) : null, hasMore },
  }
}

function parseMaximum(value) {
  if (value === undefined || value === null) return DEFAULT_MAX_PROJECTS
  const maximum = Number(value)
  if (!Number.isInteger(maximum) || maximum < 1 || maximum > MAX_PROJECTS) {
    throw new Error(`--max-projects must be a whole number between 1 and ${MAX_PROJECTS}.`)
  }
  return maximum
}

export async function inspectBehanceProfile(url, options = {}) {
  const normalizedUrl = profileUrl(url)
  const maximum = parseMaximum(options.maxProjects)
  const fetchPage = options.fetchPage || fetchHtml
  const wait = options.wait || sleep
  const projects = []
  const skipped = []
  const projectIds = new Set()
  const cursors = new Set()
  let profile = null
  let cursor = null
  let page = 0

  while (true) {
    const pageUrl = new URL(normalizedUrl)
    if (cursor) pageUrl.searchParams.set('after', cursor)
    const response = await fetchPage(pageUrl.href)
    const parsed = parseBehanceProfile(response.html, response.finalUrl || pageUrl.href)
    profile ||= parsed.profile
    page += 1

    for (const project of parsed.projects) {
      if (projectIds.has(project.id)) continue
      projectIds.add(project.id)
      projects.push(project)
    }
    skipped.push(...parsed.skipped)

    if (projects.length > maximum || (projects.length === maximum && parsed.pageInfo.hasMore)) {
      throw new Error(`This profile has more than ${maximum} public projects. Rerun with a higher --max-projects value (maximum ${MAX_PROJECTS}).`)
    }
    if (!parsed.pageInfo.hasMore) break
    if (page >= MAX_PROFILE_PAGES) {
      throw new Error(`Behance profile discovery exceeded ${MAX_PROFILE_PAGES} pages. No projects were imported.`)
    }
    if (!parsed.pageInfo.cursor || cursors.has(parsed.pageInfo.cursor)) {
      throw new Error('Behance profile pagination stopped advancing. No projects were imported.')
    }
    cursors.add(parsed.pageInfo.cursor)
    cursor = parsed.pageInfo.cursor
    await wait(options.pageDelayMs ?? PROFILE_PAGE_DELAY_MS)
  }

  if (!projects.length) throw new Error('No public, importable projects were found on this Behance profile.')
  return { profile, projects, skipped, pages: page }
}

function selectors(value) {
  if (!value) return []
  const values = Array.isArray(value) ? value : String(value).split(',')
  return values.map(entry => String(entry).trim()).filter(Boolean)
}

function selectProjects(projects, options) {
  const include = selectors(options.include)
  const exclude = selectors(options.exclude)
  if (include.length && exclude.length) throw new Error('--include and --exclude cannot be used together.')
  const matches = (project, selector) => project.id === selector || project.slug === selector
  const requested = include.length ? include : exclude
  const unknown = requested.filter(selector => !projects.some(project => matches(project, selector)))
  if (unknown.length) throw new Error(`Project selector(s) not found on this profile: ${unknown.join(', ')}`)
  if (include.length) return projects.filter(project => include.some(selector => matches(project, selector)))
  if (exclude.length) return projects.filter(project => !exclude.some(selector => matches(project, selector)))
  return projects
}

function projectOutputName(project) {
  return `${project.id}-${slugify(project.title).slice(0, 72)}`
}

async function pathExists(path) {
  try {
    await access(path)
    return true
  } catch (error) {
    if (error.code === 'ENOENT') return false
    throw error
  }
}

function sameSelection(left = {}, right = {}) {
  return JSON.stringify(left) === JSON.stringify(right)
}

async function readExistingManifest(root, expectedUrl, selection, preserveLayout) {
  if (!await pathExists(root)) return null
  const manifestPath = join(root, BATCH_MANIFEST)
  if (!await pathExists(manifestPath)) {
    throw new Error(`Output path already exists and is not a Portfolio to Site batch: ${root}`)
  }
  let manifest
  try {
    manifest = JSON.parse(await readFile(manifestPath, 'utf8'))
  } catch {
    throw new Error(`Existing ${BATCH_MANIFEST} could not be read: ${manifestPath}`)
  }
  if (manifest.schemaVersion !== 1 || manifest.kind !== 'behance-profile-import') {
    throw new Error(`Existing ${BATCH_MANIFEST} is not a supported Behance batch manifest.`)
  }
  if (manifest.profile?.url !== expectedUrl) {
    throw new Error(`This output folder belongs to a different Behance profile: ${manifest.profile?.url || 'unknown'}`)
  }
  if (!sameSelection(manifest.selection, selection)) {
    throw new Error('This batch was started with different --include or --exclude options. Use the original selection or a new output folder.')
  }
  if (Boolean(manifest.preserveLayout) !== preserveLayout) {
    throw new Error('This batch was started with a different layout mode. Use the original mode or a new output folder.')
  }
  return manifest
}

async function writeManifest(root, manifest) {
  manifest.updatedAt = new Date().toISOString()
  await writeFile(join(root, BATCH_MANIFEST), `${JSON.stringify(manifest, null, 2)}\n`, 'utf8')
}

function createManifest(discovery, selected, options, existing) {
  const previous = new Map((existing?.projects || []).map(project => [project.id, project]))
  const currentIds = new Set(selected.map(project => project.id))
  const current = selected.map(project => {
    const prior = previous.get(project.id)
    return {
      id: project.id,
      title: project.title,
      url: project.url,
      slug: project.slug,
      output: projectOutputName(project),
      status: prior?.status || 'pending',
      ...(prior?.error ? { error: prior.error } : {}),
      ...(prior?.completedAt ? { completedAt: prior.completedAt } : {}),
    }
  })
  const noLongerVisible = (existing?.projects || []).filter(project => !currentIds.has(project.id))
  const now = new Date().toISOString()
  return {
    schemaVersion: 1,
    kind: 'behance-profile-import',
    profile: discovery.profile,
    selection: options.selection,
    preserveLayout: Boolean(options.preserveLayout),
    createdAt: existing?.createdAt || now,
    updatedAt: now,
    projects: [...current, ...noLongerVisible],
    discovery: {
      pages: discovery.pages,
      publicProjects: discovery.projects.length,
      skippedProjects: discovery.skipped,
    },
  }
}

export async function importBehanceProfile(url, options = {}) {
  if (!options.rightsConfirmed) {
    throw new Error('Profile import requires --confirm-rights. Only migrate work you own or are authorized to republish.')
  }
  const discover = options.discover || inspectBehanceProfile
  const importer = options.importer || importProject
  const wait = options.wait || sleep
  const discovery = await discover(url, options)
  const selected = selectProjects(discovery.projects, options)
  if (!selected.length) throw new Error('The current selection contains no projects.')

  const selection = { include: selectors(options.include), exclude: selectors(options.exclude) }
  const preserveLayout = Boolean(options.preserveLayout)
  const outputRoot = options.write ? resolve(options.outputDirectory || './behance-portfolio') : null
  let manifest = null
  if (outputRoot) {
    const existing = await readExistingManifest(outputRoot, discovery.profile.url, selection, preserveLayout)
    if (!existing) await mkdir(outputRoot, { recursive: true })
    manifest = createManifest(discovery, selected, { selection, preserveLayout }, existing)
    await writeManifest(outputRoot, manifest)
  }

  const results = []
  let completed = 0
  let failed = 0
  let skippedExisting = 0
  for (let index = 0; index < selected.length; index += 1) {
    const project = selected[index]
    const manifestProject = manifest?.projects.find(entry => entry.id === project.id)
    const projectDirectory = outputRoot ? join(outputRoot, projectOutputName(project)) : null
    if (manifestProject?.status === 'completed' && await pathExists(projectDirectory)) {
      skippedExisting += 1
      results.push({ project, status: 'skipped', outputDirectory: projectDirectory })
      options.onProjectSkip?.(project, index + 1, selected.length)
      continue
    }

    options.onProjectStart?.(project, index + 1, selected.length)
    try {
      const result = await importer(project.url, {
        provider: 'behance',
        rightsConfirmed: true,
        write: Boolean(options.write),
        outputDirectory: projectDirectory,
        preserveLayout,
        credit: Boolean(options.credit),
        onProgress(entry, mediaCompleted, mediaTotal) {
          options.onMediaProgress?.(project, entry, mediaCompleted, mediaTotal)
        },
      })
      completed += 1
      results.push({ project, status: 'completed', outputDirectory: result.outputDirectory, result })
      if (manifestProject) {
        manifestProject.status = 'completed'
        manifestProject.completedAt = new Date().toISOString()
        delete manifestProject.error
        await writeManifest(outputRoot, manifest)
      }
      options.onProjectComplete?.(project, index + 1, selected.length)
    } catch (error) {
      failed += 1
      const message = error instanceof Error ? error.message : String(error)
      results.push({ project, status: 'failed', error: message })
      if (manifestProject) {
        manifestProject.status = 'failed'
        manifestProject.error = message
        delete manifestProject.completedAt
        await writeManifest(outputRoot, manifest)
      }
      options.onProjectError?.(project, error, index + 1, selected.length)
    }
    if (index < selected.length - 1) await wait(options.projectDelayMs ?? PROJECT_IMPORT_DELAY_MS)
  }

  return {
    profile: discovery.profile,
    discovered: discovery.projects.length,
    selected: selected.length,
    skippedRestricted: discovery.skipped.length,
    completed,
    failed,
    skippedExisting,
    results,
    outputDirectory: outputRoot,
    manifestPath: outputRoot ? join(outputRoot, BATCH_MANIFEST) : null,
  }
}
