import { MAX_IMAGE_WIDTH } from '../constants.js'
import { sanitizeRichText } from '../sanitize.js'
import { extractPresentation, safeSourceClasses } from '../presentation.js'
import {
  isHttpUrl,
  normalizeWhitespace,
  parseSrcSet,
  selectImageSource,
} from '../utils.js'

export function imageFromElement($, imageElement, dimensions = {}) {
  const image = $(imageElement)
  const width = Number(dimensions.width || image.attr('width'))
  const height = Number(dimensions.height || image.attr('height'))
  const candidates = parseSrcSet(
    image.attr('data-srcset') || image.attr('srcset'),
    Number.isFinite(width) ? width : undefined,
  )
  const fallback = image.attr('data-src') || image.attr('src')
  const src = selectImageSource(candidates, fallback, MAX_IMAGE_WIDTH)

  if (!src || !isHttpUrl(src)) throw new Error('Image module has no valid HTTP image source.')

  if (!candidates.some(candidate => candidate.src === src)) {
    candidates.push({ src, width: Number.isFinite(width) && width > 0 ? width : MAX_IMAGE_WIDTH })
    candidates.sort((left, right) => left.width - right.width)
  }

  const alt = normalizeWhitespace(image.attr('alt'))
  return {
    src,
    sourceUrl: src,
    srcSet: candidates,
    ...(Number.isFinite(width) && width > 0 ? { width } : {}),
    ...(Number.isFinite(height) && height > 0 ? { height } : {}),
    alt,
    needsAltReview: !alt,
  }
}

export function richTextBlock($, element) {
  const node = $(element)
  const html = sanitizeRichText(node.html() || '')
  const text = normalizeWhitespace(node.text())
  const presentation = extractPresentation($, node.get(0))
  return text ? { type: 'richText', html, text, ...(presentation ? { presentation } : {}) } : null
}

export function withPresentation($, element, block) {
  if (!block) return block
  const presentation = extractPresentation($, element)
  const sourceClasses = [...new Set([
    ...(block.sourceClasses || []),
    ...safeSourceClasses($(element).attr('class')),
  ])]
  return {
    ...block,
    ...(presentation ? { presentation: { ...(block.presentation || {}), ...presentation } } : {}),
    ...(sourceClasses.length ? { sourceClasses } : {}),
  }
}

export function normalizeEmbedUrl(source) {
  const url = new URL(source)

  if (url.hostname === 'player.vimeo.com' || url.hostname.endsWith('.vimeo.com')) {
    const videoId = url.pathname.match(/\/(?:video\/)?(\d+)/)?.[1]
    if (!videoId) throw new Error(`Unsupported Vimeo embed URL: ${source}`)
    return {
      provider: 'vimeo',
      embedUrl: `https://player.vimeo.com/video/${videoId}?dnt=1`,
    }
  }

  if (['www.youtube.com', 'youtube.com', 'youtu.be', 'www.youtube-nocookie.com'].includes(url.hostname)) {
    const videoId = url.hostname === 'youtu.be'
      ? url.pathname.split('/').filter(Boolean)[0]
      : url.pathname.match(/\/embed\/([^/]+)/)?.[1] || url.searchParams.get('v')
    if (!videoId) throw new Error(`Unsupported YouTube embed URL: ${source}`)
    return {
      provider: 'youtube',
      embedUrl: `https://www.youtube-nocookie.com/embed/${videoId}`,
    }
  }

  return { provider: 'other', embedUrl: source }
}

export function videoBlock($, iframeElement) {
  const iframe = $(iframeElement)
  const source = iframe.attr('data-src') || iframe.attr('src')
  if (!source || !isHttpUrl(source)) throw new Error('Embed module has no valid HTTP iframe source.')
  return {
    type: 'video',
    ...normalizeEmbedUrl(source),
    sourceUrl: source,
    title: normalizeWhitespace(iframe.attr('title')) || 'Project video',
  }
}

export function pageMetadata($) {
  return {
    title: normalizeWhitespace(
      $('meta[property="og:title"]').attr('content') ||
      $('h1').first().text() ||
      $('title').text(),
    ),
    summary: normalizeWhitespace(
      $('meta[property="og:description"]').attr('content') ||
      $('meta[name="description"]').attr('content'),
    ),
  }
}
