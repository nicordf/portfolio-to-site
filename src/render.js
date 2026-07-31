import { safeCssColor, safeSourceClasses, safeTextAlignment } from './presentation.js'
import { htmlEscape } from './utils.js'

function presentationDeclarations(presentation = {}) {
  const styles = []
  const backgroundColor = safeCssColor(presentation.backgroundColor)
  const color = safeCssColor(presentation.color)
  const textAlign = safeTextAlignment(presentation.textAlign)
  if (backgroundColor) styles.push(`background-color:${backgroundColor}`)
  if (color) styles.push(`color:${color}`)
  if (textAlign) styles.push(`text-align:${textAlign}`)
  if (presentation.fontCategory === 'serif') styles.push('font-family:Georgia,serif')
  if (presentation.fontCategory === 'monospace') styles.push('font-family:monospace')
  if (presentation.fontCategory === 'sans-serif') styles.push('font-family:Arial,sans-serif')
  return styles.join(';')
}

function presentationStyle(presentation = {}) {
  const declarations = presentationDeclarations(presentation)
  return declarations ? ` style="${htmlEscape(declarations)}"` : ''
}

function safeLocalStylesheet(value) {
  const path = String(value || '')
  return /^\.\/[a-z0-9_./-]+\.css$/i.test(path) && !path.includes('..') ? path : ''
}

function imageLayoutStyle(image) {
  const width = Number(image.width)
  const height = Number(image.height)
  const ratio = Number.isFinite(width) && Number.isFinite(height) && width > 0 && height > 0
    ? Math.min(4, Math.max(.35, width / height))
    : 1.5
  const basis = Math.round(Math.min(720, Math.max(180, ratio * 280)))
  const maxWidth = Number.isFinite(width) && width > 0 ? Math.min(2400, Math.round(width)) : 2400
  return `--media-ratio:${ratio.toFixed(3)};--media-basis:${basis}px;--media-max:${maxWidth}px`
}

function renderImage(image, eager = false, preserveLayout = false) {
  const sourceClass = preserveLayout ? ' source-media' : ''
  const sourceStyle = preserveLayout ? ` style="${imageLayoutStyle(image)}"` : ''
  return `<button class="media-button${sourceClass}" type="button" data-lightbox-src="${htmlEscape(image.src)}" data-lightbox-alt="${htmlEscape(image.alt)}" aria-label="Open image: ${htmlEscape(image.alt || 'Project image')}"${sourceStyle}><img src="${htmlEscape(image.src)}" width="${image.width || ''}" height="${image.height || ''}" alt="${htmlEscape(image.alt)}" loading="${eager ? 'eager' : 'lazy'}" decoding="async"></button>`
}

function renderBlock(block, index = 0, options = {}) {
  const preserveLayout = Boolean(options.preserveLayout)
  const originalClasses = preserveLayout ? safeSourceClasses(block.sourceClasses).join(' ') : ''
  const sourceClass = preserveLayout ? ` source-block${originalClasses ? ` ${originalClasses}` : ''}` : ''
  const sourceStyle = preserveLayout ? presentationStyle(block.presentation) : ''
  if (block.type === 'image') {
    return `<section class="media media-single${sourceClass}"${sourceStyle}>${renderImage(block.image, index === 0, preserveLayout)}</section>`
  }
  if (block.type === 'gallery') {
    const galleryClass = preserveLayout ? ' source-gallery' : ''
    const galleryStyle = [`--columns:${Math.min(block.images.length, 4)}`, preserveLayout ? presentationDeclarations(block.presentation) : ''].filter(Boolean).join(';')
    return `<section class="media gallery${galleryClass}${sourceClass}" style="${htmlEscape(galleryStyle)}">${block.images.map(image => renderImage(image, false, preserveLayout)).join('')}</section>`
  }
  if (block.type === 'richText') {
    return `<section class="prose${preserveLayout ? ` source-prose${sourceClass}` : ''}"${sourceStyle}>${block.html}</section>`
  }
  if (block.type === 'video') {
    if (block.provider === 'other') return `<section class="prose${sourceClass}"${sourceStyle}><a href="${htmlEscape(block.embedUrl)}" target="_blank" rel="noopener noreferrer">Open ${htmlEscape(block.title)}</a></section>`
    return `<section class="video${sourceClass}"${sourceStyle}><button class="video-consent" type="button" data-video-src="${htmlEscape(block.embedUrl)}" data-video-title="${htmlEscape(block.title)}"><span>Project video</span><strong>Load ${htmlEscape(block.provider)} player</strong><small>Loads third-party content on request.</small></button></section>`
  }
  if (block.type === 'columns') {
    const columnStyle = [`--column-count:${Math.min(block.columns.length, 6)}`, preserveLayout ? presentationDeclarations(block.presentation) : ''].filter(Boolean).join(';')
    return `<section class="columns${sourceClass}" style="${htmlEscape(columnStyle)}">${block.columns.map(column => `<div>${column.map((child, childIndex) => renderBlock(child, childIndex, options)).join('')}</div>`).join('')}</section>`
  }
  return ''
}

function sourcePageStyle(document) {
  const presentation = document.presentation || {}
  const backgroundColor = safeCssColor(presentation.backgroundColor) || '#ffffff'
  const color = safeCssColor(presentation.color) || '#151515'
  const titleAlignment = safeTextAlignment(presentation.titleAlignment) || 'left'
  const font = presentation.fontCategory === 'serif'
    ? 'Georgia,serif'
    : presentation.fontCategory === 'monospace'
      ? 'monospace'
      : 'Arial,Helvetica,sans-serif'
  return `--source-bg:${backgroundColor};--source-ink:${color};--source-title-align:${titleAlignment};--source-font:${font}`
}

export function renderStandalonePage(document, options = {}) {
  const preserveLayout = Boolean(options.preserveLayout)
  const creatorLine = document.creators.map(creator => htmlEscape(creator.name)).join(' · ')
  const categoryLine = document.categories.map(htmlEscape).join(' · ')
  const credit = options.credit ? `<aside class="roadbase-credit"><p>Planning the project behind your next case study?</p><a href="https://roadbase.io/?utm_source=portfolio-to-site&amp;utm_medium=generated-site&amp;utm_campaign=portfolio-migration" target="_blank" rel="noopener noreferrer">Turn a brief into a reviewable project plan and quote with Roadbase →</a></aside>` : ''
  const sourceLabel = document.source.provider === 'behance' ? 'Behance' : 'Adobe Portfolio'
  const description = document.summary || `Portfolio project: ${document.title}`
  const bodyClass = preserveLayout ? ' class="source-layout" data-layout="source"' : ' data-layout="neutral"'
  const bodyStyle = preserveLayout ? ` style="${htmlEscape(sourcePageStyle(document))}"` : ''
  const localStylesheet = safeLocalStylesheet(options.sourceStylesheet)
  const sourceStylesheet = preserveLayout && localStylesheet
    ? `<link rel="stylesheet" href="${htmlEscape(localStylesheet)}">`
    : ''
  const bodySourceClasses = preserveLayout ? safeSourceClasses(document.presentation?.bodyClasses).join(' ') : ''
  const metadata = `${creatorLine ? `<div class="meta">${creatorLine}</div>` : ''}${categoryLine ? `<div class="meta">${categoryLine}</div>` : ''}`
  const heroContent = preserveLayout
    ? `<div><div class="kicker">Source-inspired layout</div><h1>${htmlEscape(document.title)}</h1><p class="summary">${htmlEscape(description)}</p>${metadata}</div>`
    : `<div><div class="kicker">Migrated case study</div><h1>${htmlEscape(document.title)}</h1></div><div><p class="summary">${htmlEscape(description)}</p>${metadata}</div>`
  const projectMarkup = `<header class="hero">${heroContent}</header><div class="project-content"${preserveLayout ? ' id="project-modules"' : ''}>${document.blocks.map((block,index) => renderBlock(block,index,{ preserveLayout })).join('')}</div>`
  const contentMarkup = preserveLayout
    ? `<div class="source-canvas${bodySourceClasses ? ` ${htmlEscape(bodySourceClasses)}` : ''}">${projectMarkup}</div>`
    : projectMarkup

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>${htmlEscape(document.title)}</title>
  <meta name="description" content="${htmlEscape(description)}">
  <meta name="generator" content="portfolio-to-site 0.1.0 by Roadbase">
  <link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect x='7' y='7' width='18' height='18' rx='2' transform='rotate(45 16 16)' fill='%23db6e3a'/%3E%3C/svg%3E">
  ${sourceStylesheet}
  <style>
    /* Neutral mode: portable editorial fallback. Source mode: safe source-inspired geometry. */
    :root{--paper:#f4f1ea;--ink:#151515;--muted:#66635d;--line:rgba(21,21,21,.16);--accent:#db6e3a;--panel:#fff;--space:clamp(20px,4vw,56px)}
    *{box-sizing:border-box}html{scroll-behavior:smooth}body{margin:0;background:var(--paper);color:var(--ink);font-family:Arial,Helvetica,sans-serif}a{color:inherit}a:focus-visible,button:focus-visible{outline:3px solid var(--accent);outline-offset:4px}.skip{position:absolute;left:-999px;top:12px}.skip:focus{left:12px;background:#fff;padding:12px;z-index:5}.masthead{padding:24px var(--space);display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid var(--line);font-size:12px;letter-spacing:.12em;text-transform:uppercase}.masthead a{text-decoration:none}.hero{display:grid;grid-template-columns:minmax(0,1fr) minmax(220px,30vw);gap:48px;padding:clamp(72px,10vw,144px) var(--space) clamp(48px,7vw,96px);align-items:end}.kicker{font-size:12px;letter-spacing:.16em;text-transform:uppercase;color:var(--accent);font-weight:700}.hero h1{font-size:clamp(44px,8vw,116px);line-height:.9;letter-spacing:-.065em;margin:18px 0 0;max-width:11ch}.summary{font-family:Georgia,serif;font-size:clamp(18px,2vw,25px);line-height:1.45;margin:0;color:#383631}.meta{margin-top:24px;color:var(--muted);font-size:12px;letter-spacing:.08em;text-transform:uppercase}.project-content{background:var(--panel)}.media{width:100%}.media-button{display:block;width:100%;border:0;padding:0;background:#ddd;cursor:zoom-in;min-height:44px}.media img{display:block;width:100%;height:auto}.gallery{display:grid;grid-template-columns:repeat(var(--columns),minmax(0,1fr));gap:2px;background:var(--paper)}.prose{max-width:760px;margin:0 auto;padding:clamp(48px,8vw,112px) var(--space);font-family:Georgia,serif;font-size:clamp(18px,2vw,22px);line-height:1.7}.prose h2,.prose h3,.prose h4{font-family:Arial,Helvetica,sans-serif;line-height:1.05;letter-spacing:-.035em;margin:2em 0 .65em}.prose h2{font-size:clamp(30px,5vw,56px)}.prose h3{font-size:clamp(24px,3vw,36px)}.prose a{text-decoration-thickness:1px;text-underline-offset:4px}.video{aspect-ratio:16/9;background:#000}.video iframe{width:100%;height:100%;border:0}.video-consent{width:100%;height:100%;border:0;background:#171717;color:#fff;display:grid;place-content:center;gap:10px;text-align:center;cursor:pointer}.video-consent span,.video-consent small{font:12px/1.4 monospace;letter-spacing:.08em;text-transform:uppercase;color:#aaa}.video-consent strong{font-size:clamp(24px,4vw,52px);text-transform:capitalize}.columns{display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:2px;background:var(--paper)}.columns>div{background:#fff}.columns .prose{padding:48px}.roadbase-credit{margin:0;background:#151515;color:#fff;padding:clamp(48px,8vw,96px) var(--space);display:grid;grid-template-columns:1fr minmax(240px,520px);gap:24px;align-items:end}.roadbase-credit p{margin:0;font-size:clamp(30px,5vw,64px);line-height:.95;letter-spacing:-.05em}.roadbase-credit a{color:#ffbe9e;font-weight:700;text-decoration:none;line-height:1.4}.source{padding:28px var(--space);border-top:1px solid var(--line);font-size:12px;color:var(--muted);display:flex;justify-content:space-between;gap:20px}.dialog{border:0;padding:0;background:transparent;max-width:min(94vw,1400px);max-height:94vh}.dialog::backdrop{background:rgba(0,0,0,.88)}.dialog img{display:block;max-width:94vw;max-height:88vh;width:auto;height:auto}.close{position:fixed;right:18px;top:18px;width:48px;height:48px;border:1px solid rgba(255,255,255,.5);border-radius:50%;background:#111;color:#fff;font-size:24px;cursor:pointer}
    .source-layout{background:var(--source-bg);color:var(--source-ink);font-family:var(--source-font)}.source-layout .masthead,.source-layout .hero,.source-layout .project-content{background:var(--source-bg);color:var(--source-ink)}.source-layout .hero{display:block;text-align:var(--source-title-align);padding-block:clamp(64px,9vw,128px)}.source-layout .hero>div{max-width:1100px;margin-inline:auto}.source-layout .hero h1{max-width:none}.source-layout .hero .summary{max-width:760px;margin-top:28px;margin-inline:auto;color:inherit}.source-layout .media-single{display:flex;justify-content:center}.source-layout .media-single .source-media{max-width:var(--media-max)}.source-layout .source-gallery{display:flex;flex-wrap:wrap;gap:2px;padding:2px;background:var(--source-bg)}.source-layout .source-gallery .source-media{flex-grow:var(--media-ratio);flex-basis:var(--media-basis);height:clamp(220px,34vw,560px);overflow:hidden}.source-layout .source-gallery img{width:100%;height:100%;object-fit:cover}.source-layout .source-prose{max-width:900px}.source-layout .columns{grid-template-columns:repeat(var(--column-count),minmax(0,1fr));background:var(--source-bg)}.source-layout .columns>div{background:transparent}.source-layout .source-prose h2,.source-layout .source-prose h3,.source-layout .source-prose h4{font-family:inherit}
    @media(max-width:760px){.hero{grid-template-columns:1fr;gap:28px}.gallery{grid-template-columns:1fr}.roadbase-credit{grid-template-columns:1fr}.source{display:block}.source>*{display:block;margin-top:8px}.hero h1{font-size:clamp(42px,15vw,74px)}.source-layout .source-gallery{display:grid;grid-template-columns:1fr}.source-layout .source-gallery .source-media{height:auto}.source-layout .columns{grid-template-columns:1fr}}
    @media(prefers-reduced-motion:reduce){html{scroll-behavior:auto}}
  </style>
</head>
<body${bodyClass}${bodyStyle}>
  <a class="skip" href="#content">Skip to project</a>
  <header class="masthead"><strong>Portfolio project</strong><a href="${htmlEscape(document.source.url)}" target="_blank" rel="noopener noreferrer">View original ↗</a></header>
  <main id="content">
    ${contentMarkup}
    ${credit}
  </main>
  <footer class="source"><span>Source: <a href="${htmlEscape(document.source.url)}" target="_blank" rel="noopener noreferrer">${sourceLabel}</a></span><span>Generated locally with portfolio-to-site. Review layout, copy, permissions and alt text before publishing.</span></footer>
  <dialog class="dialog" aria-label="Project image"><button class="close" type="button" aria-label="Close image">×</button><img alt=""></dialog>
  <script>
    const dialog=document.querySelector('.dialog');const dialogImage=dialog.querySelector('img');let trigger=null;
    document.querySelectorAll('[data-lightbox-src]').forEach(button=>button.addEventListener('click',()=>{trigger=button;dialogImage.src=button.dataset.lightboxSrc;dialogImage.alt=button.dataset.lightboxAlt||'';dialog.showModal()}));
    document.querySelectorAll('[data-video-src]').forEach(button=>button.addEventListener('click',()=>{const iframe=document.createElement('iframe');iframe.src=button.dataset.videoSrc;iframe.title=button.dataset.videoTitle||'Project video';iframe.allow='autoplay; fullscreen; picture-in-picture';button.replaceWith(iframe)}));
    function closeDialog(){dialog.close();dialogImage.src='';trigger?.focus()}
    dialog.querySelector('.close').addEventListener('click',closeDialog);dialog.addEventListener('click',event=>{if(event.target===dialog)closeDialog()});
  </script>
</body>
</html>`
}
