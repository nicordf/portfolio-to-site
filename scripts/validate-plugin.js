import { readFile } from 'node:fs/promises'

const manifest = JSON.parse(await readFile('.codex-plugin/plugin.json', 'utf8'))
const packageManifest = JSON.parse(await readFile('package.json', 'utf8'))
const required = ['name', 'version', 'description', 'author', 'skills', 'interface']
const missing = required.filter(key => !manifest[key])
if (missing.length) throw new Error(`Plugin manifest is missing: ${missing.join(', ')}`)
if (manifest.name !== 'portfolio-to-site') throw new Error('Plugin name must match the package name.')
if (manifest.version !== packageManifest.version) throw new Error('Plugin version is out of sync with package.json.')
console.log('Plugin manifest has the required release fields.')
