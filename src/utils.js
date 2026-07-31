import { createHash } from 'node:crypto'

export function normalizeWhitespace(value) {
  return String(value ?? '').replace(/\s+/g, ' ').trim()
}

export function slugify(value) {
  return String(value)
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '') || 'portfolio-project'
}

export function isHttpUrl(value) {
  try {
    const url = new URL(value)
    return url.protocol === 'https:' || url.protocol === 'http:'
  } catch {
    return false
  }
}

export function sha256(value) {
  return createHash('sha256').update(value).digest('hex')
}

export function clone(value) {
  return structuredClone(value)
}

export function htmlEscape(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
}

export function parseSrcSet(value, intrinsicWidth) {
  if (!value) return []

  return value
    .split(',')
    .map(candidate => candidate.trim().match(/^(\S+)\s+([\d.]+)(w|x)$/))
    .filter(Boolean)
    .map(match => {
      const numeric = Number(match[2])
      const width = match[3] === 'w'
        ? Math.round(numeric)
        : Math.round((Number(intrinsicWidth) || 1400) * numeric)
      return { src: match[1], width }
    })
    .filter(candidate => isHttpUrl(candidate.src) && Number.isFinite(candidate.width) && candidate.width > 0)
    .filter((candidate, index, values) =>
      values.findIndex(item => item.src === candidate.src) === index,
    )
    .sort((left, right) => left.width - right.width)
}

export function selectImageSource(candidates, fallback, maximumWidth = 2400) {
  const bounded = candidates.filter(candidate => candidate.width <= maximumWidth)
  return bounded.at(-1)?.src || candidates[0]?.src || fallback
}

export function imageKey(source) {
  const url = new URL(source)
  return `${url.hostname}${url.pathname}`
    .replace(/\/(?:1400|2800|max_\d+|fs|original|1400_webp|2800_webp|max_\d+_webp|fs_webp)\//, '/variant/')
}

export function projectContentHash(document) {
  const stable = {
    schemaVersion: document.schemaVersion,
    slug: document.slug,
    title: document.title,
    sourceTitle: document.sourceTitle,
    summary: document.summary,
    creators: document.creators,
    categories: document.categories,
    blocks: document.blocks,
    presentation: document.presentation,
    source: {
      provider: document.source.provider,
      url: document.source.url,
    },
  }
  return sha256(JSON.stringify(stable))
}
