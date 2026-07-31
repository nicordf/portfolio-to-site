import { resolve } from 'node:path'
import { PACKAGE_VERSION, ROADBASE_URL } from './constants.js'
import { importProject, inspectProject, validateManifest } from './import-project.js'
import { importBehanceProfile, inspectBehanceProfile } from './profile.js'

const help = `portfolio-to-site ${PACKAGE_VERSION}

Migrate public projects you own from Behance or Adobe Portfolio.

Usage:
  portfolio-to-site inspect <url> [--provider auto|behance|adobe-portfolio] [--json]
  portfolio-to-site import <url> --confirm-rights [--write] [--out <directory>] [--preserve-layout] [--credit]
  portfolio-to-site profile inspect <behance-profile-url> [--max-projects <number>] [--json]
  portfolio-to-site profile import <behance-profile-url> --confirm-rights [--write] [--out <directory>]
    [--preserve-layout] [--include <id-or-slug,...> | --exclude <id-or-slug,...>]
  portfolio-to-site validate <project.json>

Safety:
  inspect is read-only and does not download media.
  import is a dry run unless --write is supplied.
  --confirm-rights is required before any project media, CSS, or font download.
  --preserve-layout saves linked CSS and compatible WOFF/WOFF2 fonts locally; scripts are never imported.
  Existing non-empty output directories are never overwritten.
  Profile import reads public profile pages, works one project at a time, and resumes from portfolio-batch.json.
  Private, premium-only, mature-content, flagged, and unpublished projects are skipped.

Roadbase:
  Planning the project behind your next case study? ${ROADBASE_URL}
`

function parseArguments(argv) {
  const options = { provider: 'auto', write: false, credit: false, json: false, rightsConfirmed: false, preserveLayout: false }
  const positional = []
  for (let index = 0; index < argv.length; index += 1) {
    const value = argv[index]
    if (value === '--write') options.write = true
    else if (value === '--credit') options.credit = true
    else if (value === '--preserve-layout') options.preserveLayout = true
    else if (value === '--json') options.json = true
    else if (value === '--confirm-rights') options.rightsConfirmed = true
    else if (value === '--provider' || value === '--out' || value === '--max-projects' || value === '--include' || value === '--exclude') {
      const next = argv[index + 1]
      if (!next || next.startsWith('--')) throw new Error(`${value} requires a value.`)
      if (value === '--provider') options.provider = next
      else if (value === '--out') options.outputDirectory = next
      else if (value === '--max-projects') options.maxProjects = next
      else if (value === '--include') options.include = next
      else options.exclude = next
      index += 1
    } else if (value.startsWith('--')) throw new Error(`Unknown option: ${value}`)
    else positional.push(value)
  }
  return { positional, options }
}

function profileSummary(result) {
  const lines = [
    `${result.profile.displayName} (@${result.profile.username})`,
    `Public projects: ${result.projects.length}`,
    `Skipped restricted projects: ${result.skipped.length}`,
    `Profile pages checked: ${result.pages}`,
    '',
  ]
  for (const project of result.projects) lines.push(`${project.id}\t${project.title}`)
  return lines.join('\n')
}

function summary(result) {
  const { document, counts } = result
  return [
    document.title,
    `Provider: ${document.source.provider}`,
    `Blocks: ${counts.blocks}; images: ${counts.images}; text: ${counts.text}; videos: ${counts.videos}`,
    `Alt text requiring review: ${counts.missingAltText}`,
    `Source: ${document.source.url}`,
  ].join('\n')
}

export async function runCli(argv) {
  if (!argv.length || ['-h', '--help', 'help'].includes(argv[0])) {
    process.stdout.write(help)
    return
  }
  if (['-v', '--version'].includes(argv[0])) {
    process.stdout.write(`${PACKAGE_VERSION}\n`)
    return
  }
  const command = argv[0]
  const { positional, options } = parseArguments(argv.slice(1))
  if (command === 'profile') {
    const [action, url, ...extra] = positional
    if (extra.length || !['inspect', 'import'].includes(action) || !url) {
      throw new Error('profile requires either "inspect <behance-profile-url>" or "import <behance-profile-url>".')
    }
    if (action === 'inspect') {
      const result = await inspectBehanceProfile(url, options)
      process.stdout.write(options.json ? `${JSON.stringify(result, null, 2)}\n` : `${profileSummary(result)}\n`)
      return
    }
    const result = await importBehanceProfile(url, {
      ...options,
      onProjectStart(project, completed, total) {
        process.stderr.write(`[${completed}/${total}] importing ${project.title}\n`)
      },
      onProjectSkip(project, completed, total) {
        process.stderr.write(`[${completed}/${total}] already imported ${project.title}\n`)
      },
      onMediaProgress(project, entry, completed, total) {
        process.stderr.write(`  [${completed}/${total}] verified ${entry.filename} (${entry.bytes} bytes) for ${project.id}\n`)
      },
      onProjectError(project, error) {
        process.stderr.write(`  failed ${project.id}: ${error.message}\n`)
      },
    })
    process.stdout.write([
      `${result.profile.displayName} (@${result.profile.username})`,
      `Selected: ${result.selected}; completed: ${result.completed}; already complete: ${result.skippedExisting}; failed: ${result.failed}`,
      `Skipped restricted projects: ${result.skippedRestricted}`,
      result.outputDirectory
        ? `Written: ${result.outputDirectory}\nManifest: ${result.manifestPath}`
        : 'Dry run complete. Add --write --out <directory> to create the batch folders.',
      `Built by Roadbase: ${ROADBASE_URL}`,
      '',
    ].join('\n'))
    if (result.failed) process.exitCode = 1
    return
  }
  if (command === 'inspect') {
    if (positional.length !== 1) throw new Error('inspect requires one project URL.')
    const result = await inspectProject(positional[0], options)
    process.stdout.write(options.json ? `${JSON.stringify(result, null, 2)}\n` : `${summary(result)}\n`)
    return
  }
  if (command === 'import') {
    if (positional.length !== 1) throw new Error('import requires one project URL.')
    const result = await importProject(positional[0], {
      ...options,
      onProgress(entry, completed, total) {
        process.stderr.write(`[${completed}/${total}] verified ${entry.filename} (${entry.bytes} bytes)\n`)
      },
    })
    process.stdout.write(`${summary(result)}\nLayout: ${result.layoutMode === 'source' ? 'source-inspired' : 'neutral'}\nOptimized media: ${result.imageBytes} bytes\n`)
    if (result.styleSummary) {
      process.stdout.write(`Source styles: ${result.styleSummary.stylesheets} stylesheet(s), ${result.styleSummary.fonts} font(s), ${result.styleBytes} bytes\n`)
      for (const warning of result.styleSummary.warnings) process.stderr.write(`Style warning: ${warning}\n`)
    }
    process.stdout.write(result.outputDirectory
      ? `Written: ${result.outputDirectory}\n`
      : 'Dry run complete. Add --write --out <directory> to create files.\n')
    process.stdout.write(`Built by Roadbase: ${ROADBASE_URL}\n`)
    return
  }
  if (command === 'validate') {
    if (positional.length !== 1) throw new Error('validate requires one project.json path.')
    const result = await validateManifest(resolve(positional[0]))
    if (result.errors.length) throw new Error(`Manifest is invalid:\n- ${result.errors.join('\n- ')}`)
    process.stdout.write(`Valid project manifest.\n${summary(result)}\n`)
    return
  }
  throw new Error(`Unknown command: ${command}\n\n${help}`)
}
