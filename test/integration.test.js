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
  const server = createServer((request, response) => {
    if (request.url === '/image.png') {
      response.writeHead(200, { 'content-type': 'image/png', 'content-length': png.length })
      response.end(png)
      return
    }
    const origin = `http://127.0.0.1:${server.address().port}`
    const html = `<!doctype html><div class="page-header"><h1 class="title">Local test</h1><p class="description">Test project.</p></div><div id="project-modules"><div class="project-module project-module-image"><img src="${origin}/image.png" alt="Orange test rectangle"></div></div>`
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
    assert.equal(media.length, 1)
    assert.match(media[0], /-[a-f0-9]{12}\.webp$/)
    const html = await readFile(join(output, 'index.html'), 'utf8')
    assert.match(html, /Roadbase/)
    assert.match(html, /\.\/media\//)
    assert.match(html, /data-layout="source"/)
    assert.equal(result.layoutMode, 'source')
    const manifest = JSON.parse(await readFile(join(output, 'project.json'), 'utf8'))
    assert.equal(manifest.rights.confirmedByUser, true)
    assert.equal(manifest.media.length, 1)
  } finally {
    server.close()
    await rm(directory, { recursive: true, force: true })
  }
})
