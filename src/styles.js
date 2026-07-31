import { basename, extname } from 'node:path'
import * as cheerio from 'cheerio'
import postcss from 'postcss'
import selectorParser from 'postcss-selector-parser'
import {
  MAX_FONT_BYTES,
  MAX_FONTS,
  MAX_STYLESHEET_BYTES,
  MAX_STYLESHEETS,
  MAX_TOTAL_FONT_BYTES,
  MAX_TOTAL_STYLESHEET_BYTES,
  USER_AGENT,
} from './constants.js'
import { isHttpUrl, sha256, slugify } from './utils.js'

function resolveHttpUrl(value, baseUrl) {
  try {
    const resolved = new URL(value, baseUrl).toString()
    return isHttpUrl(resolved) ? resolved : ''
  } catch {
    return ''
  }
}

function stylesheetSources(html, pageUrl) {
  const $ = cheerio.load(html)
  const sources = []
  for (const link of $('link[href]').toArray()) {
    const rel = String($(link).attr('rel') || '').toLowerCase().split(/\s+/)
    if (!rel.includes('stylesheet')) continue
    const url = resolveHttpUrl($(link).attr('href'), pageUrl)
    if (url) sources.push({ url, baseUrl: url, label: url })
  }
  $('style').each((index, element) => {
    const css = $(element).text()
    if (css.trim()) sources.push({ css, baseUrl: pageUrl, label: `inline style ${index + 1}` })
  })
  const seen = new Set()
  return sources.filter(source => {
    const key = source.url || `${source.label}:${sha256(source.css)}`
    if (seen.has(key)) return false
    seen.add(key)
    return true
  }).slice(0, MAX_STYLESHEETS)
}

async function fetchBounded(url, accept, maximumBytes) {
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 30_000)
  let response
  try {
    response = await fetch(url, {
      headers: { accept, 'user-agent': USER_AGENT },
      redirect: 'follow',
      signal: controller.signal,
    })
  } finally {
    clearTimeout(timeout)
  }
  if (!response.ok) throw new Error(`HTTP ${response.status}`)
  const declaredLength = Number(response.headers.get('content-length'))
  if (Number.isFinite(declaredLength) && declaredLength > maximumBytes) {
    throw new Error(`asset exceeds ${Math.round(maximumBytes / 1024)} KB`)
  }
  const buffer = Buffer.from(await response.arrayBuffer())
  if (buffer.length > maximumBytes) throw new Error(`asset exceeds ${Math.round(maximumBytes / 1024)} KB`)
  return { buffer, contentType: (response.headers.get('content-type') || '').toLowerCase(), finalUrl: response.url || url }
}

function sniffFont(buffer) {
  const signature = buffer.subarray(0, 4).toString('ascii')
  if (signature === 'wOF2') return { extension: 'woff2', mime: 'font/woff2' }
  if (signature === 'wOFF') return { extension: 'woff', mime: 'font/woff' }
  throw new Error('font is not WOFF or WOFF2')
}

function splitCssList(value) {
  const items = []
  let start = 0
  let depth = 0
  let quote = ''
  for (let index = 0; index < value.length; index += 1) {
    const character = value[index]
    if (quote) {
      if (character === quote && value[index - 1] !== '\\') quote = ''
      continue
    }
    if (character === '"' || character === "'") quote = character
    else if (character === '(') depth += 1
    else if (character === ')') depth = Math.max(0, depth - 1)
    else if (character === ',' && depth === 0) {
      items.push(value.slice(start, index).trim())
      start = index + 1
    }
  }
  items.push(value.slice(start).trim())
  return items.filter(Boolean)
}

function fontBaseName(url) {
  const pathname = new URL(url).pathname
  const raw = basename(pathname, extname(pathname))
  return slugify(raw).slice(0, 40) || 'source-font'
}

function importedUrl(params, baseUrl) {
  const match = params.match(/(?:url\(\s*)?["']?([^"')\s]+)["']?\s*\)?/i)
  return match ? resolveHttpUrl(match[1], baseUrl) : ''
}

function prefixSelector(selector) {
  return selectorParser(selectors => {
    selectors.each(item => {
      let anchored = false
      for (const node of [...item.nodes]) {
        if ((node.type === 'tag' && /^(?:html|body)$/i.test(node.value)) || (node.type === 'pseudo' && node.value === ':root')) {
          if (!anchored) {
            node.replaceWith(selectorParser.className({ value: 'source-canvas' }))
            anchored = true
          } else {
            if (node.prev()?.type === 'combinator') node.prev().remove()
            node.remove()
          }
        }
      }
      if (!anchored) {
        item.prepend(selectorParser.combinator({ value: ' ' }))
        item.prepend(selectorParser.className({ value: 'source-canvas' }))
      }
    })
  }).processSync(selector)
}

export async function prepareStyleAssets(html, pageUrl, options = {}) {
  const warnings = []
  const $ = cheerio.load(html)
  if ($('script[src*="use.typekit.net"], script[src*="p.typekit.net"]').length) {
    warnings.push('Adobe Fonts loaded through Typekit were not copied because their self-hosting rights are licensed separately.')
  }
  const fontEntries = new Map()
  const visitedStylesheets = new Set()
  let stylesheetBytes = 0
  let fontBytes = 0
  let stylesheetCount = 0

  async function fetchFont(url) {
    if (fontEntries.has(url)) return fontEntries.get(url)
    if (fontEntries.size >= MAX_FONTS) throw new Error(`font limit of ${MAX_FONTS} reached`)
    const fetched = await fetchBounded(url, 'font/woff2,font/woff,application/font-woff,application/octet-stream', MAX_FONT_BYTES)
    const sniffed = sniffFont(fetched.buffer)
    if (fetched.contentType && /(?:html|javascript|svg)/i.test(fetched.contentType)) throw new Error(`unsafe font content type ${fetched.contentType}`)
    fontBytes += fetched.buffer.length
    if (fontBytes > MAX_TOTAL_FONT_BYTES) throw new Error(`font total exceeds ${MAX_TOTAL_FONT_BYTES / 1024 / 1024} MB`)
    const hash = sha256(fetched.buffer)
    const filename = `${fontBaseName(url)}-${hash.slice(0, 12)}.${sniffed.extension}`
    const entry = {
      kind: 'font',
      sourceUrl: url,
      filename,
      path: `./media/${filename}`,
      mime: sniffed.mime,
      bytes: fetched.buffer.length,
      sha256: hash,
      ...(options.retainBuffers ? { buffer: fetched.buffer } : {}),
    }
    fontEntries.set(url, entry)
    return entry
  }

  async function localizeFontSource(value, baseUrl) {
    const localized = []
    for (const item of splitCssList(value)) {
      if (/^local\(/i.test(item)) {
        localized.push(item)
        continue
      }
      const match = item.match(/url\(\s*(["']?)(.*?)\1\s*\)/i)
      if (!match) continue
      const url = resolveHttpUrl(match[2], baseUrl)
      if (!url) continue
      try {
        const entry = await fetchFont(url)
        localized.push(item.replace(match[0], `url("./${entry.filename}")`))
      } catch (error) {
        warnings.push(`Skipped font ${url}: ${error.message}`)
      }
    }
    return localized.join(', ')
  }

  async function processCss(css, baseUrl, label, depth = 0) {
    const bytes = Buffer.byteLength(css)
    stylesheetBytes += bytes
    if (stylesheetBytes > MAX_TOTAL_STYLESHEET_BYTES) {
      warnings.push(`Skipped ${label}: stylesheet total exceeds ${MAX_TOTAL_STYLESHEET_BYTES / 1024 / 1024} MB`)
      return ''
    }
    let root
    try {
      root = postcss.parse(css, { from: label })
    } catch (error) {
      warnings.push(`Skipped ${label}: CSS could not be parsed (${error.reason || error.message})`)
      return ''
    }

    const imported = []
    root.walkAtRules(/^import$/i, rule => {
      const url = importedUrl(rule.params, baseUrl)
      if (url && depth < 2) imported.push(url)
      rule.remove()
    })
    root.walkAtRules(/^(?:charset|namespace|document)$/i, rule => rule.remove())

    const fontRules = []
    root.walkAtRules(/^font-face$/i, rule => fontRules.push(rule))
    for (const rule of fontRules) {
      const sources = []
      rule.walkDecls(/^src$/i, declaration => sources.push(declaration))
      for (const declaration of sources) {
        declaration.value = await localizeFontSource(declaration.value, baseUrl)
        if (!declaration.value) declaration.remove()
      }
      if (!rule.nodes?.some(node => node.type === 'decl' && node.prop.toLowerCase() === 'src')) rule.remove()
    }

    root.walkDecls(declaration => {
      const property = declaration.prop.toLowerCase()
      const value = declaration.value
      if (/^(?:behavior|-moz-binding)$/i.test(property) || /(?:expression\s*\(|javascript\s*:|vbscript\s*:)/i.test(value)) {
        declaration.remove()
        return
      }
      if ((property === 'display' && /^none$/i.test(value)) ||
          (property === 'visibility' && /^hidden$/i.test(value)) ||
          (property === 'opacity' && Number(value) === 0)) {
        declaration.remove()
        return
      }
      const inFontFace = declaration.parent?.type === 'atrule' && declaration.parent.name.toLowerCase() === 'font-face'
      if (/url\s*\(/i.test(value) && !inFontFace) declaration.remove()
    })

    root.walkRules(rule => {
      if (rule.parent?.type === 'atrule' && /keyframes$/i.test(rule.parent.name)) return
      try {
        rule.selector = prefixSelector(rule.selector)
      } catch {
        warnings.push(`Removed an unsupported selector from ${label}: ${rule.selector}`)
        rule.remove()
      }
    })

    const importedCss = []
    for (const url of imported) importedCss.push(await processSheet({ url, baseUrl: url, label: url }, depth + 1))
    stylesheetCount += 1
    return [...importedCss, root.toString()].filter(Boolean).join('\n')
  }

  async function processSheet(source, depth = 0) {
    if (source.url) {
      if (visitedStylesheets.has(source.url)) return ''
      if (visitedStylesheets.size >= MAX_STYLESHEETS) {
        warnings.push(`Skipped ${source.url}: stylesheet limit of ${MAX_STYLESHEETS} reached`)
        return ''
      }
      visitedStylesheets.add(source.url)
      try {
        const fetched = await fetchBounded(source.url, 'text/css,*/*;q=0.1', MAX_STYLESHEET_BYTES)
        if (fetched.contentType && /(?:html|javascript|svg)/i.test(fetched.contentType)) throw new Error(`unsafe content type ${fetched.contentType}`)
        return processCss(fetched.buffer.toString('utf8'), fetched.finalUrl, source.label, depth)
      } catch (error) {
        warnings.push(`Skipped stylesheet ${source.url}: ${error.message}`)
        return ''
      }
    }
    return processCss(source.css, source.baseUrl, source.label, depth)
  }

  const cssParts = []
  for (const source of stylesheetSources(html, pageUrl)) cssParts.push(await processSheet(source))
  const css = cssParts.filter(Boolean).join('\n\n')
  const cssBuffer = Buffer.from(css)
  const cssEntry = css
    ? {
        kind: 'stylesheet',
        sourceUrl: pageUrl,
        filename: 'source.css',
        path: './media/source.css',
        mime: 'text/css',
        bytes: cssBuffer.length,
        sha256: sha256(cssBuffer),
        ...(options.retainBuffers ? { buffer: cssBuffer } : {}),
      }
    : null

  return {
    cssEntry,
    fontEntries: [...fontEntries.values()],
    entries: [cssEntry, ...fontEntries.values()].filter(Boolean),
    stylesheetCount,
    fontCount: fontEntries.size,
    totalBytes: cssBuffer.length + fontBytes,
    warnings,
  }
}
