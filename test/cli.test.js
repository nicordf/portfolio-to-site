import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'

test('documents the source-inspired layout option in CLI help', () => {
  const result = spawnSync(process.execPath, ['bin/portfolio-to-site.js', '--help'], {
    cwd: process.cwd(),
    encoding: 'utf8',
  })
  assert.equal(result.status, 0)
  assert.match(result.stdout, /--preserve-layout/)
  assert.match(result.stdout, /saves linked CSS and compatible WOFF\/WOFF2 fonts locally/)
  assert.match(result.stdout, /profile inspect <behance-profile-url>/)
  assert.match(result.stdout, /resumes from portfolio-batch\.json/)
})
