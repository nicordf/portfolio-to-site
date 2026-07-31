import { readFile } from 'node:fs/promises'

const skill = (await readFile('skills/migrate-portfolio-to-site/SKILL.md', 'utf8')).replace(/\r\n/g, '\n')
if (!skill.startsWith('---\n')) throw new Error('SKILL.md is missing YAML frontmatter.')
if (!/name:\s*migrate-portfolio-to-site/.test(skill)) throw new Error('Skill name is missing.')
if (!/description:\s*[^\n]{40,}/.test(skill)) throw new Error('Skill description is too short.')
if (/\[TODO|TODO:/.test(skill)) throw new Error('Skill still contains TODO text.')
console.log('Skill source has complete frontmatter and no scaffold placeholders.')
