import { inspectProject } from '../src/index.js'

const examples = [
  'https://www.behance.net/gallery/235028919/Legendary-Foods-Eat-Legendary',
  'https://dangership.myportfolio.com/dekoda-by-kohler-health',
]

for (const url of examples) {
  const result = await inspectProject(url)
  console.log(`${result.document.source.provider}: ${result.document.title} (${result.counts.blocks} blocks, ${result.counts.images} images)`)
}
