import { isAdobePortfolioHtml, parseAdobePortfolio } from './adobe-portfolio.js'
import { isBehanceHtml, isBehanceUrl, parseBehance } from './behance.js'

export function detectProvider(url, html, requested = 'auto') {
  if (requested !== 'auto') return requested
  if (isBehanceUrl(url)) return 'behance'
  if (isAdobePortfolioHtml(html)) return 'adobe-portfolio'
  if (isBehanceHtml(html)) return 'behance'
  throw new Error('Unsupported source. Use a public Behance project or Adobe Portfolio project URL.')
}

export function parseSource(html, url, options = {}) {
  const provider = detectProvider(url, html, options.provider || 'auto')
  if (provider === 'behance') return parseBehance(html, url, options)
  if (provider === 'adobe-portfolio') return parseAdobePortfolio(html, url, options)
  throw new Error(`Unsupported provider: ${provider}`)
}
