import * as cheerio from 'cheerio'

const allowedTags = new Set([
  'a', 'b', 'br', 'div', 'em', 'h2', 'h3', 'h4', 'i', 'li', 'ol', 'p',
  'span', 'strong', 'ul',
])

export function sanitizeRichText(rawHtml) {
  const $ = cheerio.load(`<div id="migration-root">${rawHtml || ''}</div>`)
  const root = $('#migration-root')
  root.find('script,style,iframe,object,embed,form,input,button,svg').remove()

  for (const element of root.find('*').toArray().reverse()) {
    const tagName = element.tagName?.toLowerCase()
    const node = $(element)

    if (!tagName || !allowedTags.has(tagName)) {
      node.replaceWith(node.contents())
      continue
    }

    const style = node.attr('style') || ''
    const className = node.attr('class') || ''
    const isBold = tagName === 'span' && (
      /font-weight\s*:\s*(?:bold|[6-9]00)/i.test(style) ||
      /(?:^|\s)bold(?:\s|$)/i.test(className)
    )
    const href = tagName === 'a' ? node.attr('href') : undefined
    const safeHref = href && (/^(?:https?:|mailto:)/i.test(href) || href.startsWith('/'))
      ? href
      : undefined

    for (const attribute of Object.keys(element.attribs || {})) {
      node.removeAttr(attribute)
    }

    if (safeHref) {
      node.attr('href', safeHref)
      if (/^https?:/i.test(safeHref)) {
        node.attr('target', '_blank')
        node.attr('rel', 'noopener noreferrer')
      }
    } else if (tagName === 'a') {
      node.replaceWith(node.contents())
      continue
    }

    if (isBold) node.replaceWith(`<strong>${node.html() || ''}</strong>`)
  }

  return (root.html() || '').trim()
}
