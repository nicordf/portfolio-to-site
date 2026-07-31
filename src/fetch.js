import { MAX_HTML_BYTES, USER_AGENT } from './constants.js'
import { isHttpUrl } from './utils.js'

export async function fetchHtml(url) {
  if (!isHttpUrl(url)) throw new Error('Source URL must use HTTP or HTTPS.')

  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 30_000)
  let response
  try {
    response = await fetch(url, {
      headers: {
        accept: 'text/html,application/xhtml+xml',
        'user-agent': USER_AGENT,
      },
      redirect: 'follow',
      signal: controller.signal,
    })
  } finally {
    clearTimeout(timeout)
  }

  if (!response.ok) throw new Error(`Source returned HTTP ${response.status}: ${url}`)
  const contentType = response.headers.get('content-type') || ''
  if (!/text\/html|application\/xhtml\+xml/i.test(contentType)) {
    throw new Error(`Source did not return HTML (${contentType || 'unknown content type'}).`)
  }

  const contentLength = Number(response.headers.get('content-length'))
  if (Number.isFinite(contentLength) && contentLength > MAX_HTML_BYTES) {
    throw new Error(`Source HTML exceeds the ${MAX_HTML_BYTES / 1024 / 1024} MB limit.`)
  }

  const html = await response.text()
  if (Buffer.byteLength(html) > MAX_HTML_BYTES) {
    throw new Error(`Source HTML exceeds the ${MAX_HTML_BYTES / 1024 / 1024} MB limit.`)
  }

  return { html, finalUrl: response.url || url }
}
