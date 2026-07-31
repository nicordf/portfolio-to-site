import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import sharp from 'sharp'
import { importProject } from '../src/index.js'

test('imports verified media and writes an atomic standalone project', async () => {
  const png = await sharp({ create: { width: 80, height: 50, channels: 3, background: '#db6e3a' } }).png().toBuffer()
  const woff2 = Buffer.concat([Buffer.from('wOF2'), Buffer.alloc(64, 1)])
  const server = createServer((request, response) => {
    if (request.url === '/image.png') {
      response.writeHead(200, { 'content-type': 'image/png', 'content-length': png.length })
      response.end(png)
      return
    }
    if (request.url === '/source.css') {
      const css = `@font-face{font-family:"Local Test";src:url("/font.woff2") format("woff2")}body{font-family:"Local Test";background-image:url("https://tracker.example/pixel.png")}html body .project-module-image{border:7px solid #123456}.hidden{display:none}`
      response.writeHead(200, { 'content-type': 'text/css', 'content-length': Buffer.byteLength(css) })
      response.end(css)
      return
    }
    if (request.url === '/font.woff2') {
      response.writeHead(200, { 'content-type': 'font/woff2', 'content-length': woff2.length })
      response.end(woff2)
      return
    }
    const origin = `http://127.0.0.1:${server.address().port}`
    const html = `<!doctype html><link rel="stylesheet" href="${origin}/source.css"><div class="page-header"><h1 class="title">Local test</h1><p class="description">Test project.</p></div><div id="project-modules"><div class="project-module project-module-image"><img src="${origin}/image.png" alt="Orange test rectangle"></div></div>`
    response.writeHead(200, { 'content-type': 'text/html' })
    response.end(html)
  })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  const directory = await mkdtemp(join(tmpdir(), 'portfolio-to-site-'))
  const output = join(directory, 'case-study')
  try {
    await assert.rejects(() => importProject(`http://127.0.0.1:${server.address().port}/project`), /confirm-rights/)
    const result = await importProject(`http://127.0.0.1:${server.address().port}/project`, {
      rightsConfirmed: true,
      write: true,
      outputDirectory: output,
      credit: true,
      preserveLayout: true,
    })
    assert.equal(result.counts.images, 1)
    const media = await readdir(join(output, 'media'))
    assert.equal(media.length, 3)
    assert.ok(media.some(filename => /-[a-f0-9]{12}\.webp$/.test(filename)))
    assert.ok(media.some(filename => /-[a-f0-9]{12}\.woff2$/.test(filename)))
    assert.ok(media.includes('source.css'))
    const html = await readFile(join(output, 'index.html'), 'utf8')
    assert.match(html, /Roadbase/)
    assert.match(html, /\.\/media\//)
    assert.match(html, /data-layout="source"/)
    assert.match(html, /<link rel="stylesheet" href="\.\/media\/source\.css">/)
    assert.match(html, /project-module-image/)
    assert.equal(result.layoutMode, 'source')
    assert.equal(result.styleSummary.stylesheets, 1)
    assert.equal(result.styleSummary.fonts, 1)
    const css = await readFile(join(output, 'media', 'source.css'), 'utf8')
    assert.match(css, /\.source-canvas \.project-module-image/)
    assert.doesNotMatch(css, /\.source-canvas\s+body/)
    assert.match(css, /url\("\.\/[a-z0-9-]+\.woff2"\)/)
    assert.doesNotMatch(css, /tracker\.example|display:none/)
    const manifest = JSON.parse(await readFile(join(output, 'project.json'), 'utf8'))
    assert.equal(manifest.rights.confirmedByUser, true)
    assert.equal(manifest.media.length, 1)
    assert.equal(manifest.styles.fonts.length, 1)
  } finally {
    server.close()
    await rm(directory, { recursive: true, force: true })
  }
})
