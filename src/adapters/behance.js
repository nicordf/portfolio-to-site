import * as cheerio from 'cheerio'
import { createProjectDocument } from '../schema.js'
import { normalizeWhitespace } from '../utils.js'
import { extractPagePresentation } from '../presentation.js'
import {
  imageFromElement,
  pageMetadata,
  richTextBlock,
  videoBlock,
  withPresentation,
} from './shared.js'

function parseJsonLd($) {
  for (const element of $('script[type="application/ld+json"]').toArray()) {
    try {
      const parsed = JSON.parse($(element).text())
      const values = Array.isArray(parsed) ? parsed : [parsed]
      const artwork = values.find(value => value?.['@type'] === 'VisualArtwork')
      if (artwork) return artwork
    } catch {
      // Ignore unrelated invalid JSON-LD and continue with page metadata.
    }
  }
  return null
}

function scriptedImages($, section) {
  const images = []
  for (const script of section.find('script[type="text/html"]').toArray()) {
    const fragment = cheerio.load($(script).html() || $(script).text() || '')
    for (const image of fragment('img').toArray()) images.push({ $, image, fragment })
  }
  return images.map(({ image, fragment }) => imageFromElement(fragment, image))
}

function uniqueImages(images) {
  return images.filter((image, index, values) =>
    values.findIndex(candidate => candidate.src === image.src) === index,
  )
}

function parseSection($, sectionElement) {
  const section = $(sectionElement)
  const present = block => withPresentation($, sectionElement, block)

  const text = section.find('.js-project-module--text .main-text, .project-module-text .main-text').first()
  if (text.length) return present(richTextBlock($, text))

  const iframe = section.find('iframe').first().get(0)
  if (iframe) return present(videoBlock($, iframe))

  if (section.find('.js-grid-main, .grid--main').length) {
    const normalImages = section.find('.grid__item-container img').toArray().map(image => imageFromElement($, image, {
      width: $(image).closest('.grid__item-container').attr('data-width'),
      height: $(image).closest('.grid__item-container').attr('data-height'),
    }))
    const images = uniqueImages([...normalImages, ...scriptedImages($, section)])
    if (!images.length) throw new Error('Behance media collection has no images.')
    return present(images.length === 1 ? { type: 'image', image: images[0] } : { type: 'gallery', images })
  }

  const imageElement = section.find('.js-project-module--image img, .project-module-image img').first().get(0)
  if (imageElement) return present({ type: 'image', image: imageFromElement($, imageElement) })

  const className = section.find('.project-module').first().attr('class') || section.attr('class') || '(no class)'
  throw new Error(`Unsupported Behance project module: ${className}`)
}

export function isBehanceUrl(value) {
  try {
    const url = new URL(value)
    return url.hostname === 'behance.net' || url.hostname === 'www.behance.net'
  } catch {
    return false
  }
}

export function isBehanceHtml(html) {
  return /behance\.net/i.test(html) && /js-project-module|Project-projectModuleContainer/.test(html)
}

export function parseBehance(html, url, options = {}) {
  const $ = cheerio.load(html)
  const sections = $('#project-modules section.project-module-container, #project-modules > section').toArray()
  if (!sections.length) throw new Error('Behance project module container is missing or empty.')

  const blocks = sections.map(section => parseSection($, section)).filter(Boolean)
  if (!blocks.length) throw new Error('No supported Behance content was extracted.')

  const jsonLd = parseJsonLd($)
  const meta = pageMetadata($)
  const creators = (Array.isArray(jsonLd?.creator) ? jsonLd.creator : [jsonLd?.creator])
    .filter(Boolean)
    .map(creator => ({ name: creator.name, url: creator.url }))
  const categories = normalizeWhitespace($('meta[name="keywords"]').attr('content'))
    .split(',')
    .map(value => value.trim())
    .filter(Boolean)

  return createProjectDocument({
    title: jsonLd?.name || meta.title.replace(/\s*::\s*Behance\s*$/i, ''),
    sourceTitle: jsonLd?.name || meta.title,
    summary: jsonLd?.description || meta.summary,
    creators,
    categories,
    blocks,
    presentation: extractPagePresentation($),
    provider: 'behance',
    url,
    rightsConfirmed: options.rightsConfirmed,
  })
}
