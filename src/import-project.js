import { access, mkdir, rename, rm, writeFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { randomUUID } from 'node:crypto'
import { fetchHtml } from './fetch.js'
import { parseSource } from './adapters/index.js'
import { prepareMedia } from './media.js'
import { renderStandalonePage } from './render.js'
import { countContent, validateProjectDocument } from './schema.js'

function publicManifest(document, entries = []) {
  return { ...document, media: entries.map(({ buffer: _buffer, ...entry }) => entry) }
}

async function assertOutputAvailable(outputDirectory) {
  try {
    await access(outputDirectory)
    throw new Error(`Output path already exists: ${outputDirectory}`)
  } catch (error) {
    if (error.code !== 'ENOENT') throw error
  }
}

async function writeProject(outputDirectory, html, manifest, entries) {
  const target = resolve(outputDirectory)
  await assertOutputAvailable(target)
  const temporary = join(dirname(target), `.portfolio-to-site-${randomUUID()}`)
  await mkdir(join(temporary, 'media'), { recursive: true })
  try {
    await Promise.all([
      writeFile(join(temporary, 'index.html'), html, 'utf8'),
      writeFile(join(temporary, 'project.json'), `${JSON.stringify(manifest, null, 2)}\n`, 'utf8'),
      ...entries.map(entry => writeFile(join(temporary, 'media', entry.filename), entry.buffer)),
    ])
    await rename(temporary, target)
  } catch (error) {
    await rm(temporary, { recursive: true, force: true })
    throw error
  }
  return target
}

export async function inspectProject(url, options = {}) {
  const { html, finalUrl } = await fetchHtml(url)
  const document = parseSource(html, finalUrl, { provider: options.provider, rightsConfirmed: false })
  const errors = validateProjectDocument(document)
  if (errors.length) throw new Error(`Project extraction failed:\n- ${errors.join('\n- ')}`)
  return { document, counts: countContent(document.blocks) }
}

export async function importProject(url, options = {}) {
  if (!options.rightsConfirmed) {
    throw new Error('Media download requires --confirm-rights. Only migrate work you own or are authorized to republish.')
  }
  const { html, finalUrl } = await fetchHtml(url)
  const sourceDocument = parseSource(html, finalUrl, { provider: options.provider, rightsConfirmed: true })
  const sourceErrors = validateProjectDocument(sourceDocument)
  if (sourceErrors.length) throw new Error(`Project extraction failed:\n- ${sourceErrors.join('\n- ')}`)

  const prepared = await prepareMedia(sourceDocument, {
    retainBuffers: Boolean(options.write),
    onProgress: options.onProgress,
  })
  const preparedErrors = validateProjectDocument(prepared.document)
  if (preparedErrors.length) throw new Error(`Prepared project is invalid:\n- ${preparedErrors.join('\n- ')}`)

  const preserveLayout = Boolean(options.preserveLayout)
  const htmlOutput = renderStandalonePage(prepared.document, {
    credit: Boolean(options.credit),
    preserveLayout,
  })
  const manifest = publicManifest(prepared.document, prepared.entries)
  let outputDirectory = null
  if (options.write) {
    outputDirectory = await writeProject(
      options.outputDirectory || './portfolio-project',
      htmlOutput,
      manifest,
      prepared.entries,
    )
  }
  return {
    document: prepared.document,
    manifest,
    counts: countContent(prepared.document.blocks),
    totalBytes: prepared.totalBytes,
    layoutMode: preserveLayout ? 'source' : 'neutral',
    outputDirectory,
    html: options.write ? undefined : htmlOutput,
  }
}

export async function validateManifest(manifestPath) {
  const { readFile } = await import('node:fs/promises')
  const manifest = JSON.parse(await readFile(manifestPath, 'utf8'))
  const errors = validateProjectDocument(manifest)
  return { manifest, document: manifest, errors, counts: countContent(manifest.blocks || []) }
}
