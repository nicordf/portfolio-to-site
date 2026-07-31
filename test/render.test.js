import test from 'node:test'
import assert from 'node:assert/strict'
import { load } from 'cheerio'
import { renderStandalonePage } from '../src/index.js'

const document = {
  title: 'A & B', summary: 'Case <study>', creators: [{ name: 'Studio' }], categories: ['Branding'],
  source: { provider: 'behance', url: 'https://www.behance.net/gallery/1/example' },
  blocks: [{ type: 'richText', html: '<p>Approved text.</p>', text: 'Approved text.' }],
}

test('makes visible Roadbase credit opt-in', () => {
  assert.doesNotMatch(renderStandalonePage(document), /<aside class="roadbase-credit">/)
  assert.match(renderStandalonePage(document, { credit: true }), /<aside class="roadbase-credit">/)
})

test('escapes metadata and preserves approved rich text', () => {
  const html = renderStandalonePage(document)
  const $ = load(html)
  assert.match(html, /A &amp; B/)
  assert.match(html, /Case &lt;study&gt;/)
  assert.match(html, /<p>Approved text.<\/p>/)
  assert.equal($('body').attr('data-layout'), 'neutral')
  assert.equal($('.hero').children('div').length, 2)
})

test('keeps third-party video players behind an explicit load action', () => {
  const html = renderStandalonePage({
    ...document,
    blocks: [{
      type: 'video',
      provider: 'vimeo',
      embedUrl: 'https://player.vimeo.com/video/123?dnt=1',
      sourceUrl: 'https://vimeo.com/123',
      title: 'Showreel',
    }],
  })
  assert.match(html, /data-video-src="https:\/\/player\.vimeo\.com\/video\/123\?dnt=1"/)
  assert.doesNotMatch(html, /<iframe src="https:\/\/player\.vimeo\.com/)
})

test('renders an opt-in source-inspired layout from safe presentation hints', () => {
  const html = renderStandalonePage({
    ...document,
    presentation: {
      backgroundColor: '#121212',
      color: '#f5f5f5',
      fontCategory: 'serif',
      titleAlignment: 'center',
    },
    blocks: [
      {
        type: 'gallery',
        sourceClasses: ['project-module', 'project-module-gallery'],
        presentation: { backgroundColor: '#202020' },
        images: [
          { src: './media/wide.webp', alt: 'Wide image', width: 1600, height: 800 },
          { src: './media/tall.webp', alt: 'Tall image', width: 800, height: 1200 },
        ],
      },
      {
        type: 'richText',
        html: '<p>Aligned copy.</p>',
        text: 'Aligned copy.',
        presentation: { textAlign: 'right', color: '#eeeeee' },
      },
    ],
  }, { preserveLayout: true, sourceStylesheet: './media/source.css' })
  const $ = load(html)
  assert.match(html, /class="source-layout" data-layout="source"/)
  assert.match(html, /--source-bg:#121212/)
  assert.match(html, /source-gallery/)
  assert.match(html, /--media-ratio:2\.000/)
  assert.match(html, /--media-ratio:0\.667/)
  assert.match(html, /text-align:right/)
  assert.match(html, /<link rel="stylesheet" href="\.\/media\/source\.css">/)
  assert.match(html, /project-module-gallery/)
  assert.match(html, /class="source-canvas/)
  assert.doesNotMatch(html, /javascript:/)
  assert.equal($('.hero').children('div').length, 1)
})

test('sanitizes presentation hints supplied through a manifest', () => {
  const html = renderStandalonePage({
    ...document,
    presentation: { backgroundColor: 'url(javascript:alert(1))', titleAlignment: 'sideways' },
    blocks: [{
      type: 'richText', html: '<p>Safe.</p>', text: 'Safe.',
      sourceClasses: ['project-module', '"><script>alert(1)</script>'],
      presentation: { color: 'expression(alert(1))', textAlign: 'center' },
    }],
  }, { preserveLayout: true, sourceStylesheet: 'javascript:alert(1)' })
  assert.doesNotMatch(html, /javascript:|expression\(/)
  assert.match(html, /text-align:center/)
  assert.match(html, /project-module/)
  assert.doesNotMatch(html, /<link rel="stylesheet"/)
})
