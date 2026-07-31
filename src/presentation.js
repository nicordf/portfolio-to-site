import { normalizeWhitespace } from './utils.js'

const allowedAlignments = new Set(['left', 'center', 'right', 'justify'])
const allowedNamedColors = new Set(['black', 'white', 'transparent'])
const safeClassName = /^[a-z_][a-z0-9_-]{0,63}$/i

function styleDeclarations(value) {
  const declarations = new Map()
  for (const declaration of String(value || '').split(';')) {
    const separator = declaration.indexOf(':')
    if (separator < 1) continue
    const property = declaration.slice(0, separator).trim().toLowerCase()
    const propertyValue = declaration.slice(separator + 1).trim()
    if (property && propertyValue) declarations.set(property, propertyValue)
  }
  return declarations
}

export function safeCssColor(value) {
  const normalized = normalizeWhitespace(value).toLowerCase()
  if (allowedNamedColors.has(normalized)) return normalized
  if (/^#[0-9a-f]{3,8}$/i.test(normalized)) return normalized
  if (/^rgba?\(\s*(?:\d{1,3}\s*,\s*){2}\d{1,3}(?:\s*,\s*(?:0|1|0?\.\d+))?\s*\)$/i.test(normalized)) {
    const channels = normalized.match(/[\d.]+/g)?.map(Number) || []
    if (channels.slice(0, 3).every(channel => channel >= 0 && channel <= 255) &&
        (channels.length === 3 || (channels[3] >= 0 && channels[3] <= 1))) return normalized
  }
  return ''
}

export function safeTextAlignment(value) {
  const normalized = normalizeWhitespace(value).toLowerCase()
  return allowedAlignments.has(normalized) ? normalized : ''
}

export function safeSourceClasses(value) {
  const classes = Array.isArray(value) ? value : String(value || '').split(/\s+/)
  return [...new Set(classes.map(item => String(item).trim()).filter(item => safeClassName.test(item)))].slice(0, 16)
}

export function extractPresentation($, element) {
  if (!element) return undefined
  const node = $(element)
  const declarations = styleDeclarations(node.attr('style'))
  const textAlign = safeTextAlignment(declarations.get('text-align') || node.attr('align'))
  const backgroundColor = safeCssColor(declarations.get('background-color'))
  const color = safeCssColor(declarations.get('color'))
  const fontValue = normalizeWhitespace(declarations.get('font-family')).toLowerCase()
  const fontCategory = /\bmonospace\b/.test(fontValue)
    ? 'monospace'
    : /\bserif\b/.test(fontValue) && !/\bsans-serif\b/.test(fontValue)
      ? 'serif'
      : fontValue
        ? 'sans-serif'
        : ''

  const presentation = {
    ...(textAlign ? { textAlign } : {}),
    ...(backgroundColor ? { backgroundColor } : {}),
    ...(color ? { color } : {}),
    ...(fontCategory ? { fontCategory } : {}),
  }
  return Object.keys(presentation).length ? presentation : undefined
}

export function extractPagePresentation($) {
  const body = extractPresentation($, $('body').first().get(0)) || {}
  const header = extractPresentation($, $('.page-header, header').first().get(0)) || {}
  const presentation = {
    ...(body.backgroundColor ? { backgroundColor: body.backgroundColor } : {}),
    ...(body.color ? { color: body.color } : {}),
    ...(body.fontCategory ? { fontCategory: body.fontCategory } : {}),
    ...(header.textAlign || body.textAlign ? { titleAlignment: header.textAlign || body.textAlign } : {}),
    ...(safeSourceClasses($('body').first().attr('class')).length ? { bodyClasses: safeSourceClasses($('body').first().attr('class')) } : {}),
  }
  return Object.keys(presentation).length ? presentation : undefined
}
