import test from 'node:test'
import assert from 'node:assert/strict'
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
  assert.match(html, /A &amp; B/)
  assert.match(html, /Case &lt;study&gt;/)
  assert.match(html, /<p>Approved text.<\/p>/)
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
