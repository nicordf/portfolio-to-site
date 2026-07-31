# Integration checklist

Use `project.json` as an evidence and review artifact, not as unquestioned source truth.

## Before integration

- Confirm the source URL and rights statement.
- Check the content hash and provider.
- Review the title, description, creator names, links, video embeds, and content order.
- Add useful alt text where `needsAltReview` is true.
- Confirm every media file decodes locally and has no unexpected embedded text or stale branding.
- For a profile batch, review `portfolio-batch.json`, every skipped-project reason, and every failed project before integration.

## Existing-site integration

1. Inspect the site's native project-page template and routing.
2. Map structured blocks into that template without flattening galleries, columns, or videos.
3. Generate a dry-run diff.
4. Preserve canonical URLs or add deliberate permanent redirects.
5. Run the site's build, internal-link checks, structured-data checks, and desktop/mobile browser review.
6. Require explicit approval before replacing or publishing an existing project page.

The default generated `index.html` is portable fallback output. The optional `--preserve-layout` version also saves linked CSS and compatible web fonts locally, but still requires a side-by-side review. Prefer the site's native components when integrating into a maintained website.
