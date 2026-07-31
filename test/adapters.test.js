import test from 'node:test'
import assert from 'node:assert/strict'
import { parseSource } from '../src/index.js'

test('parses an Adobe Portfolio project', () => {
  const html = `<!doctype html><title>Example</title><div class="page-header"><h1 class="title">Identity System</h1><p class="description">A flexible visual identity.</p></div><div id="project-modules"><div class="project-module project-module-image"><img src="https://example.com/hero.jpg" width="1200" height="800" alt="Identity system applications"></div><div class="project-module project-module-text"><div class="rich-text"><h2>Approach</h2><p>Built for many formats.</p><script>alert(1)</script></div></div></div>`
  const result = parseSource(html, 'https://studio.myportfolio.com/identity', { rightsConfirmed: true })
  assert.equal(result.source.provider, 'adobe-portfolio')
  assert.equal(result.title, 'Identity System')
  assert.equal(result.blocks.length, 2)
  assert.doesNotMatch(result.blocks[1].html, /script|alert/)
})

test('parses a Behance project and JSON-LD', () => {
  const html = `<!doctype html><meta name="keywords" content="Branding, Packaging"><script type="application/ld+json">{"@type":"VisualArtwork","name":"Packaging Study","description":"A packaging case study.","creator":{"name":"Example Studio","url":"https://www.behance.net/example"}}</script><div id="project-modules"><section class="project-module-container"><div class="project-module js-project-module--image"><img src="https://example.com/package.jpg" alt="Package on a shelf"></div></section><section class="project-module-container"><div class="project-module js-project-module--text"><div class="main-text"><p>Clear and direct.</p></div></div></section></div>`
  const result = parseSource(html, 'https://www.behance.net/gallery/1/example', { rightsConfirmed: true })
  assert.equal(result.source.provider, 'behance')
  assert.equal(result.title, 'Packaging Study')
  assert.deepEqual(result.categories, ['Branding', 'Packaging'])
  assert.equal(result.creators[0].name, 'Example Studio')
})
