# Portfolio to Site

Move a public project you own from Behance or Adobe Portfolio into portable JSON, verified local media, and a standalone website page.

Portfolio to Site is free, open source, and local-first. There is no hosted processing service and no account: your machine downloads and optimizes the project, so the maintainer does not pay your compute or token costs.

Built by [Roadbase](https://roadbase.io/?utm_source=portfolio-to-site&utm_medium=github&utm_campaign=portfolio-migration), the project-planning and quoting workspace for creative freelancers and agencies.

## What it does

- Extracts one Behance or Adobe Portfolio project from a URL you provide.
- Preserves ordered image, gallery, text, video, and column blocks.
- Sanitizes imported rich text.
- Rejects SVG, script, HTML, fake-image, oversized, and undecodable media payloads.
- Re-encodes static images as content-hashed WebP files and preserves animation.
- Produces `project.json`, `index.html`, and a local `media/` directory.
- Offers an opt-in source-inspired layout that preserves block order, image proportions, gallery flow, columns, linked CSS, and compatible WOFF/WOFF2 fonts.
- Defaults to inspection and dry runs; never overwrites a populated folder.
- Includes a Codex skill for review-led migration into an existing site.

It does not crawl profiles, bypass private projects, publish automatically, or grant rights to someone else's work.

## Install

Node.js 20 or newer is required.

```bash
npm install --global portfolio-to-site
```

Until the npm release is available, install directly from GitHub:

```bash
npm install --global github:nicordf/portfolio-to-site
```

## Use

Inspect a project without downloading its media:

```bash
portfolio-to-site inspect "https://www.behance.net/gallery/..."
```

Validate every image and preview the migration without writing files:

```bash
portfolio-to-site import "https://www.behance.net/gallery/..." --confirm-rights
```

Write a new output directory:

```bash
portfolio-to-site import "https://www.behance.net/gallery/..." \
  --confirm-rights --write --out "./my-case-study"
```

Keep the source layout and styling:

```bash
portfolio-to-site import "<url>" --confirm-rights --write \
  --preserve-layout --out "./case-study"
```

This mode saves linked CSS and compatible WOFF/WOFF2 fonts inside `media/`. CSS selectors are limited to the imported project and remote asset URLs are removed. Scripts, tracking, navigation, and platform chrome are not copied.

Add an optional, visible Roadbase credit to the generated page:

```bash
portfolio-to-site import "<url>" --confirm-rights --write --out "./case-study" --credit
```

Validate a generated manifest:

```bash
portfolio-to-site validate "./case-study/project.json"
```

## Output

```text
my-case-study/
├── index.html
├── project.json
└── media/
    ├── project-image-3f82c1d40c02.webp
    ├── source.css
    ├── source-font-a1b2c3d4e5f6.woff2
    └── ...
```

The standard import creates a clean, portable page. `--preserve-layout` also brings over the source CSS, compatible web fonts, structure, and image proportions. For an established website, map `project.json` into the site's native components and review the result before replacing or publishing a page.

## Codex plugin

This repository is also a valid skills-only Codex plugin. Its workflow tells Codex to inspect first, respect ownership, generate a dry-run diff, review alt text and images, and stop before publication until approval.

The plugin bundle lives at the repository root in `.codex-plugin/`, with the skill in `skills/migrate-portfolio-to-site/`. It is ready for local installation and submission to the Codex plugin directory; directory publication is a separate review process from this GitHub release.

## Responsible use

Only run import for work and assets you own or are authorized to republish. A public URL is not itself a license. Review source terms, client agreements, model/property releases, fonts, stock assets, and third-party embeds before publication. Adobe Fonts loaded through Typekit are not copied because their self-hosting rights are licensed separately.

Behance and Adobe Portfolio markup can change. The importer fails when it encounters an unknown project module instead of silently losing content. Please open an issue with a public example URL and no confidential material when that happens.

## Development

```bash
npm install
npm run check
npm test
npm run test:live
```

## Roadbase

Planning the project behind your next case study? [Turn a brief into a reviewable project plan and quote with Roadbase](https://roadbase.io/?utm_source=portfolio-to-site&utm_medium=github&utm_campaign=portfolio-migration).

Roadbase output is a draft to review and adjust. It does not guarantee accuracy, profitability, client approval, or scope control.
