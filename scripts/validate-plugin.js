import { readFile } from 'node:fs/promises'

const manifest = JSON.parse(await readFile('.codex-plugin/plugin.json', 'utf8'))
const required = ['name', 'version', 'description', 'author', 'skills', 'interface']
const missing = required.filter(key => !manifest[key])
if (missing.length) throw new Error(`Plugin manifest is missing: ${missing.join(', ')}`)
if (manifest.name !== 'portfolio-to-site') throw new Error('Plugin name must match the package name.')
if (manifest.version !== '0.1.0') throw new Error('Plugin version is out of sync.')
console.log('Plugin manifest has the required release fields.')
