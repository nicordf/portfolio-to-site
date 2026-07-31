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

function parseModule($, moduleElement) {
  const module = $(moduleElement)
  const present = block => withPresentation($, moduleElement, block)

  if (module.hasClass('project-module-image')) {
    const imageElement = module.find('img.e2e-site-project-module-image, img').first().get(0)
    if (!imageElement) throw new Error('Image module has no image element.')
    return present({ type: 'image', image: imageFromElement($, imageElement) })
  }

  if (module.hasClass('project-module-media_collection')) {
    const images = module.find('.grid__item-container').toArray().map(container => {
      const imageElement = $(container).find('img.grid__item-image, img').first().get(0)
      if (!imageElement) throw new Error('Media collection item has no image element.')
      return imageFromElement($, imageElement, {
        width: $(container).attr('data-width'),
        height: $(container).attr('data-height'),
      })
    })
    if (!images.length) throw new Error('Media collection module has no images.')
    return present({ type: 'gallery', images })
  }

  if (module.hasClass('project-module-text')) {
    return present(richTextBlock($, module.find('.rich-text, .main-text').first()))
  }

  if (module.hasClass('project-module-embed')) {
    const iframe = module.find('iframe').first().get(0)
    if (!iframe) throw new Error('Embed module has no iframe.')
    return present(videoBlock($, iframe))
  }

  if (module.hasClass('project-module-tree')) {
    const columns = module.find('.tree-child-wrapper').toArray().map(wrapper =>
      $(wrapper).find('.project-module').toArray().map(child => parseModule($, child)).filter(Boolean),
    ).filter(column => column.length)
    if (!columns.length) throw new Error('Column module has no supported child content.')
    return present({ type: 'columns', columns })
  }

  const className = module.attr('class') || '(no class)'
  throw new Error(`Unsupported Adobe Portfolio module: ${className}`)
}

export function isAdobePortfolioHtml(html) {
  return /id=["']project-modules["']/.test(html) && /project-module-(?:image|text|embed|media_collection|tree)/.test(html)
}

export function parseAdobePortfolio(html, url, options = {}) {
  const $ = cheerio.load(html)
  const modules = $('#project-modules > .project-module').toArray()
  if (!modules.length) throw new Error('Adobe Portfolio project module container is missing or empty.')

  const blocks = modules.map(module => parseModule($, module)).filter(Boolean)
  if (!blocks.length) throw new Error('No supported Adobe Portfolio content was extracted.')

  const meta = pageMetadata($)
  const title = normalizeWhitespace($('.page-header .title').first().text()) || meta.title
  const summary = normalizeWhitespace($('.page-header .description').first().text()) || meta.summary

  return createProjectDocument({
    title,
    sourceTitle: title,
    summary,
    creators: [],
    categories: [],
    blocks,
    presentation: extractPagePresentation($),
    provider: 'adobe-portfolio',
    url,
    rightsConfirmed: options.rightsConfirmed,
  })
}
