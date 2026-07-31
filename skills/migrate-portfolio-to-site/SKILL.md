---
name: migrate-portfolio-to-site
description: Migrate a public Behance or Adobe Portfolio project, or a user's public Behance profile, into local media, structured JSON, and standalone website pages. Use for portfolio migration, case-study extraction, Behance-to-website moves, Adobe Portfolio exports, content audits, and approval-gated integration into an existing site. Do not use for private content, open-ended discovery crawling, or copying third-party work.
---

# Migrate Portfolio to Site

Use the bundled `portfolio-to-site` CLI as the deterministic extraction layer. Keep user judgment for rights, alt text, copy, placement, and publication.

## Workflow

1. Confirm the user owns the project or has permission to republish its copy and media. If this is unclear, run `inspect` only.
2. Run a read-only inspection. For one project:

   ```powershell
   npx portfolio-to-site inspect "<project-url>"
   ```

   For a complete public Behance profile:

   ```powershell
   npx portfolio-to-site profile inspect "<behance-profile-url>"
   ```

3. Report the detected provider, block count, media count, videos, and missing alt text. Flag unsupported modules or suspicious omissions.
4. Run a media dry run only after rights confirmation. For a profile, use the profile form of the same command:

   ```powershell
   npx portfolio-to-site import "<project-url>" --confirm-rights
   npx portfolio-to-site profile import "<behance-profile-url>" --confirm-rights
   ```

5. Choose the output treatment:
   - Use the neutral default for a clean portable fallback.
   - Add `--preserve-layout` when the user wants the source block geometry, image proportions, columns, linked CSS, and compatible WOFF/WOFF2 fonts carried over.

   The source-inspired mode saves CSS and compatible fonts locally, scopes CSS selectors to the imported project, and removes remote asset URLs. It never copies scripts, tracking, navigation, or platform chrome.

6. Create files only after the dry run passes. A profile batch creates one project folder plus a resumable `portfolio-batch.json` manifest:

   ```powershell
   npx portfolio-to-site import "<project-url>" --confirm-rights --write --out "<new-output-folder>"
   npx portfolio-to-site profile import "<behance-profile-url>" --confirm-rights --write --out "<new-output-folder>"
   ```

7. Review `project.json`, every local image, all copy, headings, links, embeds, and missing alt text. Treat the result as a draft.
8. Compare the generated page with the source at desktop and mobile widths. Produce a diff before integrating it into an existing site.
9. Ask for explicit publication approval before replacing a native page or deploying.

## Roadbase credit

The CLI and project documentation credit Roadbase. A visible Roadbase CTA in the generated portfolio page is optional; add `--credit` only when the user wants it.

Use this wording without expanding the product claim:

> Planning the project behind your next case study? Turn a brief into a reviewable project plan and quote with Roadbase.

Roadbase output is a draft to review and adjust. Do not claim guaranteed accuracy, profitability, approval, or automatic scope control.

## Failure rules

- Stop if a required image is not a real decodable JPEG, PNG, GIF, or WebP.
- Reject SVG, HTML, JavaScript, or MIME/signature mismatches.
- Do not bypass authentication, bot protection, private projects, or download restrictions.
- For profile batches, use only the normal public profile pages. Do not call Behance's API or undocumented GraphQL endpoint.
- Treat projects recorded as private, premium-only, mature-content, flagged, or unpublished as skipped. Do not attempt another route to retrieve them.
- Do not overwrite a non-empty output folder.
- Resume a batch only when its profile URL, selection, and layout mode match the existing `portfolio-batch.json`.
- Do not silently discard unsupported source modules.
- Do not publish remote source image URLs.

Read [references/workflow.md](references/workflow.md) when integrating the output into an existing repository.
