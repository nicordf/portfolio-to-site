import { isHttpUrl, normalizeWhitespace, projectContentHash, slugify } from './utils.js'

const blockTypes = new Set(['image', 'gallery', 'richText', 'video', 'columns'])

export function countContent(blocks) {
  const counts = { blocks: 0, images: 0, text: 0, videos: 0, columns: 0, missingAltText: 0 }

  function visit(block) {
    counts.blocks += 1
    if (block.type === 'image') {
      counts.images += 1
      if (block.image.needsAltReview) counts.missingAltText += 1
    } else if (block.type === 'gallery') {
      counts.images += block.images.length
      counts.missingAltText += block.images.filter(image => image.needsAltReview).length
    } else if (block.type === 'richText') {
      counts.text += 1
    } else if (block.type === 'video') {
      counts.videos += 1
    } else if (block.type === 'columns') {
      counts.columns += 1
      block.columns.flat().forEach(visit)
    }
  }

  blocks.forEach(visit)
  return counts
}

export function createProjectDocument(input) {
  const now = new Date().toISOString()
  const document = {
    schemaVersion: 1,
    slug: slugify(input.slug || input.title),
    title: normalizeWhitespace(input.title),
    sourceTitle: normalizeWhitespace(input.sourceTitle || input.title),
    summary: normalizeWhitespace(input.summary),
    creators: (input.creators || []).map(creator => ({
      name: normalizeWhitespace(creator.name),
      ...(isHttpUrl(creator.url) ? { url: creator.url } : {}),
    })).filter(creator => creator.name),
    categories: [...new Set((input.categories || []).map(normalizeWhitespace).filter(Boolean))],
    blocks: input.blocks,
    ...(input.presentation ? { presentation: input.presentation } : {}),
    source: {
      provider: input.provider,
      url: input.url,
      fetchedAt: now,
      contentHash: '',
    },
    rights: {
      confirmedByUser: Boolean(input.rightsConfirmed),
    },
    review: {
      status: 'needs-review',
      missingAltText: countContent(input.blocks).missingAltText,
    },
    generator: {
      name: 'portfolio-to-site',
      version: '0.1.0',
    },
  }
  document.source.contentHash = projectContentHash(document)
  return document
}

export function validateProjectDocument(document) {
  const errors = []
  if (document?.schemaVersion !== 1) errors.push('schemaVersion must be 1')
  if (!document?.title) errors.push('title is required')
  if (!document?.slug) errors.push('slug is required')
  if (!isHttpUrl(document?.source?.url)) errors.push('source.url must be HTTP(S)')
  if (!Array.isArray(document?.blocks) || !document.blocks.length) errors.push('at least one content block is required')

  function validateImage(image, path) {
    if (!image || (!isHttpUrl(image.sourceUrl || image.src) && !String(image?.src || '').startsWith('./'))) {
      errors.push(`${path}.src is invalid`)
    }
    if (typeof image?.alt !== 'string') errors.push(`${path}.alt must be a string`)
  }

  function validateBlock(block, path) {
    if (!blockTypes.has(block?.type)) {
      errors.push(`${path}.type is unsupported`)
      return
    }
    if (block.type === 'image') validateImage(block.image, `${path}.image`)
    if (block.type === 'gallery') {
      if (!Array.isArray(block.images) || !block.images.length) errors.push(`${path}.images is empty`)
      block.images?.forEach((image, index) => validateImage(image, `${path}.images[${index}]`))
    }
    if (block.type === 'richText' && !block.text) errors.push(`${path}.text is empty`)
    if (block.type === 'video' && !isHttpUrl(block.embedUrl)) errors.push(`${path}.embedUrl is invalid`)
    if (block.type === 'columns') block.columns?.flat().forEach((child, index) => validateBlock(child, `${path}.columns[${index}]`))
  }

  document?.blocks?.forEach((block, index) => validateBlock(block, `blocks[${index}]`))
  return errors
}
