import { basename, extname } from 'node:path'
import sharp from 'sharp'
import {
  MAX_IMAGE_BYTES,
  MAX_ANIMATION_FRAMES,
  MAX_DECODE_PIXELS,
  MAX_FRAME_PIXELS,
  MAX_IMAGES,
  MAX_IMAGE_WIDTH,
  MAX_TOTAL_IMAGE_BYTES,
  USER_AGENT,
} from './constants.js'
import { clone, imageKey, sha256, slugify } from './utils.js'

function sniffImage(buffer) {
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { format: 'jpeg', extension: 'jpg', mime: 'image/jpeg' }
  }
  if (buffer.length >= 8 && buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    return { format: 'png', extension: 'png', mime: 'image/png' }
  }
  if (buffer.length >= 6 && ['GIF87a', 'GIF89a'].includes(buffer.subarray(0, 6).toString('ascii'))) {
    return { format: 'gif', extension: 'gif', mime: 'image/gif' }
  }
  if (buffer.length >= 12 && buffer.subarray(0, 4).toString('ascii') === 'RIFF' && buffer.subarray(8, 12).toString('ascii') === 'WEBP') {
    return { format: 'webp', extension: 'webp', mime: 'image/webp' }
  }
  throw new Error('Media payload is not a supported JPEG, PNG, GIF, or WebP image.')
}

async function fetchImage(url) {
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 45_000)
  let response
  try {
    response = await fetch(url, {
      headers: { accept: 'image/avif,image/webp,image/png,image/jpeg,image/gif', 'user-agent': USER_AGENT },
      redirect: 'follow',
      signal: controller.signal,
    })
  } finally {
    clearTimeout(timeout)
  }
  if (!response.ok) throw new Error(`Image returned HTTP ${response.status}: ${url}`)

  const declaredType = (response.headers.get('content-type') || '').split(';')[0].trim().toLowerCase()
  if (declaredType.includes('svg') || declaredType.includes('html') || declaredType.includes('javascript')) {
    throw new Error(`Unsafe image content type ${declaredType}: ${url}`)
  }

  const declaredLength = Number(response.headers.get('content-length'))
  if (Number.isFinite(declaredLength) && declaredLength > MAX_IMAGE_BYTES) {
    throw new Error(`Image exceeds the ${MAX_IMAGE_BYTES / 1024 / 1024} MB per-file limit: ${url}`)
  }

  const buffer = Buffer.from(await response.arrayBuffer())
  if (buffer.length > MAX_IMAGE_BYTES) {
    throw new Error(`Image exceeds the ${MAX_IMAGE_BYTES / 1024 / 1024} MB per-file limit: ${url}`)
  }
  const sniffed = sniffImage(buffer)
  if (declaredType.startsWith('image/') && declaredType !== sniffed.mime) {
    const compatible = declaredType === 'image/jpg' && sniffed.mime === 'image/jpeg'
    if (!compatible) throw new Error(`Image MIME/signature mismatch (${declaredType} vs ${sniffed.mime}): ${url}`)
  }
  return { buffer, ...sniffed }
}

function mediaBaseName(url) {
  const pathname = new URL(url).pathname
  const raw = basename(pathname, extname(pathname))
  return slugify(raw).slice(0, 48) || 'project-image'
}

async function processImage(sourceUrl, retainBuffer) {
  const fetched = await fetchImage(sourceUrl)
  const metadata = await sharp(fetched.buffer, { animated: true, limitInputPixels: false }).metadata()
  if (!metadata.width || !metadata.height) throw new Error(`Image dimensions could not be decoded: ${sourceUrl}`)

  const animated = Number(metadata.pages || 1) > 1
  const pages = Number(metadata.pages || 1)
  const frameHeight = Number(metadata.pageHeight || metadata.height)
  const framePixels = metadata.width * frameHeight
  const decodePixels = framePixels * pages
  if (framePixels > MAX_FRAME_PIXELS) throw new Error(`Image frame exceeds the ${MAX_FRAME_PIXELS} pixel limit: ${sourceUrl}`)
  if (pages > MAX_ANIMATION_FRAMES) throw new Error(`Animation exceeds the ${MAX_ANIMATION_FRAMES} frame limit: ${sourceUrl}`)
  if (decodePixels > MAX_DECODE_PIXELS) throw new Error(`Image exceeds the ${MAX_DECODE_PIXELS} decoded-pixel limit: ${sourceUrl}`)

  let pipeline = sharp(fetched.buffer, { animated, limitInputPixels: MAX_DECODE_PIXELS })
    .resize({ width: MAX_IMAGE_WIDTH, withoutEnlargement: true })
  if (!animated) pipeline = pipeline.rotate()
  const output = await pipeline
    .webp({ quality: animated ? 78 : 84, effort: animated ? 3 : 5, loop: 0 })
    .toBuffer()
  const extension = 'webp'
  const mime = 'image/webp'

  const outputMetadata = await sharp(output, { animated: true, limitInputPixels: MAX_DECODE_PIXELS }).metadata()
  const hash = sha256(output)
  const filename = `${mediaBaseName(sourceUrl)}-${hash.slice(0, 12)}.${extension}`
  return {
    key: imageKey(sourceUrl),
    sourceUrl,
    filename,
    path: `./media/${filename}`,
    mime,
    bytes: output.length,
    sha256: hash,
    width: outputMetadata.width,
    height: outputMetadata.pageHeight || outputMetadata.height,
    animated,
    ...(retainBuffer ? { buffer: output } : {}),
  }
}

export function collectImages(document) {
  const images = []
  function visit(block) {
    if (block.type === 'image') images.push(block.image)
    if (block.type === 'gallery') images.push(...block.images)
    if (block.type === 'columns') block.columns.flat().forEach(visit)
  }
  document.blocks.forEach(visit)
  return images
}

export async function prepareMedia(document, options = {}) {
  const sources = [...new Set(collectImages(document).map(image => image.sourceUrl || image.src))]
  if (sources.length > MAX_IMAGES) throw new Error(`Project has ${sources.length} images; the safety limit is ${MAX_IMAGES}.`)

  const entries = []
  let totalBytes = 0
  for (const source of sources) {
    const entry = await processImage(source, Boolean(options.retainBuffers))
    totalBytes += entry.bytes
    if (totalBytes > MAX_TOTAL_IMAGE_BYTES) {
      throw new Error(`Optimized media exceeds the ${MAX_TOTAL_IMAGE_BYTES / 1024 / 1024} MB project limit.`)
    }
    entries.push(entry)
    options.onProgress?.(entry, entries.length, sources.length)
  }

  const byKey = new Map(entries.map(entry => [entry.key, entry]))
  const rewritten = clone(document)
  function rewriteImage(image) {
    const entry = byKey.get(imageKey(image.sourceUrl || image.src))
    if (!entry) throw new Error(`Prepared media is missing for ${image.src}`)
    image.sourceUrl = image.sourceUrl || image.src
    image.src = entry.path
    image.srcSet = []
    image.width = entry.width
    image.height = entry.height
  }
  function visit(block) {
    if (block.type === 'image') rewriteImage(block.image)
    if (block.type === 'gallery') block.images.forEach(rewriteImage)
    if (block.type === 'columns') block.columns.flat().forEach(visit)
  }
  rewritten.blocks.forEach(visit)
  return { document: rewritten, entries, totalBytes }
}
