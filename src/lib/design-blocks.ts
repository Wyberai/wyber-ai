// One-click changes with our own components: swap a page section for another design, make the first screen a video or motion hero, or add a
// block to the page. Pure text edits on the project's files: no AI. Anything this cannot do safely is refused, and the screen offers the chat.

import { GALLERY, importsFor, type GalleryCategory, type GalleryOption, type LibraryName } from './component-gallery'
import { WYBER_SECTIONS_PATH, WYBER_SECTIONS_SOURCE } from './wyber-sections'
import { WYBER_IMMERSIVE_PATH, WYBER_IMMERSIVE_SOURCE } from './wyber-immersive'
import { HERO_TARGETS, TAKES_VIDEO, heroElement, heroOnPage, readElement, replaceHero } from './hero-replace'

type FileValue = { content?: string; [key: string]: unknown } | string
export type Files = Record<string, FileValue>
const text = (v: FileValue | undefined) => (typeof v === 'string' ? v : v?.content ?? '')

/** Designs of one kind take the same words and pictures, so one can stand in for another without losing anything. */
const SWAPPABLE: readonly GalleryCategory[] = ['Header', 'Hero', 'Features', 'Steps', 'About', 'FAQ', 'Call to action', 'Contact', 'Footer']
const NEEDS_PICTURE = new Set(['HeroSplitPhoto', 'HeroFullBleed', 'CtaPhoto'])
const PAGE_FILE = /^src\/(?!wyber-)[^]*\.(tsx|jsx)$/
const motionHero = (id: string) => (HERO_TARGETS as readonly string[]).includes(id)

const importLine = (module: LibraryName) => new RegExp(`import\\s*\\{([^}]*)\\}\\s*from\\s*(['"])((?:\\.\\.?\\/)+${module})\\2;?`)
const imported = (source: string, module: LibraryName) => (importLine(module).exec(source)?.[1] ?? '').split(',').map(s => s.trim()).filter(Boolean)
const tag = (name: string) => new RegExp(`<(/?)${name}(?![A-Za-z0-9_])`, 'g')

export type PlacedSection = { file: string; option: GalleryOption; others: GalleryOption[] }

/** What can stand in for a design: others of its kind, and for a first screen the motion heroes too. */
function standIns(option: GalleryOption): GalleryOption[] {
  const motion = GALLERY.filter(o => o.from === 'wyber-immersive' && motionHero(o.id) && o.id !== option.id)
  if (option.from === 'wyber-immersive') return motion
  const same = GALLERY.filter(o => !o.from && o.category === option.category && o.id !== option.id)
  return option.category === 'Hero' ? [...same, ...motion] : same
}

/** The sections on the page that can be swapped. */
export function sectionsOnPage(files: Files): PlacedSection[] {
  const found: (PlacedSection & { at: number })[] = []
  for (const file of Object.keys(files).filter(p => PAGE_FILE.test(p)).sort()) {
    const source = text(files[file])
    const names = [...imported(source, 'wyber-sections').map(n => ({ n, motion: false })), ...imported(source, 'wyber-immersive').filter(motionHero).map(n => ({ n, motion: true }))]
    for (const { n, motion } of names) {
      const option = GALLERY.find(o => o.id === n && (motion ? o.from === 'wyber-immersive' : !o.from && SWAPPABLE.includes(o.category)))
      const at = source.search(tag(n))
      if (option && at >= 0) found.push({ file, option, others: standIns(option), at })
    }
  }
  return found.sort((a, b) => a.file.localeCompare(b.file) || a.at - b.at).map(({ file, option, others }) => ({ file, option, others }))
}

export type BlockResult = { ok: true; written: Record<string, string>; note: string } | { ok: false; reason: string }
export type BlockExtras = { video?: string; topic?: string; usage?: string }

/** Only a plain https address of a video file goes into the page. */
export const cleanVideo = (url: unknown): string | undefined =>
  typeof url === 'string' && /^https:\/\/[A-Za-z0-9._~:/?#@!$&()*+,;=%-]+$/.test(url) && /\.(mp4|webm|mov)(\?|#|$)/i.test(url) && url.length < 600 ? url : undefined

const photoFor = (topic?: string) => `image="{{wyber-image: ${(topic || 'a welcoming local business').replace(/[^\p{L}\p{N} ,'-]/gu, ' ').trim().slice(0, 80) || 'a welcoming local business'}, natural light editorial photograph | 16:9}}"`

/** A project that keeps its own copy of a library may have an older one without a newer design. */
function refreshed(files: Files, module: LibraryName, names: string[]): Record<string, string> {
  const [path, source] = module === 'wyber-sections' ? [WYBER_SECTIONS_PATH, WYBER_SECTIONS_SOURCE] : module === 'wyber-immersive' ? [WYBER_IMMERSIVE_PATH, WYBER_IMMERSIVE_SOURCE] : ['', '']
  const own = path ? text(files[path]) : ''
  return own && names.some(n => !own.includes(`export function ${n}(`)) ? { [path]: source } : {}
}

const owns = (source: string, name: string, module: LibraryName) => {
  const rest = source.replace(importLine(module), '')
  return new RegExp(`import[^;\\n]*\\b${name}\\b[^;\\n]*from|(function|const|class)\\s+${name}\\b`).test(rest)
}

/** Adds names to a library's import line, writing the line if there is none. */
function withImport(source: string, module: LibraryName, names: string[], from = './'): string {
  const have = imported(source, module)
  const wanted = names.filter(n => !have.includes(n))
  if (!wanted.length) return source
  const line = importLine(module)
  return line.test(source)
    ? source.replace(line, (_all, _list, quote: string, path: string) => `import { ${[...have, ...wanted].join(', ')} } from ${quote}${path}${quote}`)
    : `import { ${wanted.join(', ')} } from '${from}${module}'\n` + source
}

/** Drops a name from a library's import line when nothing uses it any more. */
function withoutUnused(source: string, module: LibraryName, name: string): string {
  const line = importLine(module)
  const rest = source.replace(line, '')
  if (new RegExp(`(?<![A-Za-z0-9_'"])${name}(?![A-Za-z0-9_])`).test(rest)) return source
  const kept = imported(source, module).filter(n => n !== name)
  return source.replace(line, (_all, _list, quote: string, path: string) => (kept.length ? `import { ${kept.join(', ')} } from ${quote}${path}${quote}` : ''))
}

export function swapSection(files: Files, file: string, fromId: string, toId: string, extras: BlockExtras = {}): BlockResult {
  const source = text(files[file])
  const from = GALLERY.find(o => o.id === fromId)
  const to = GALLERY.find(o => o.id === toId)
  if (from && to && fromId === toId && TAKES_VIDEO.has(toId)) {
    const element = readElement(source, toId)
    const video = cleanVideo(extras.video)
    if (!element) return { ok: false, reason: 'That section is no longer on the page.' }
    if (!video) return { ok: false, reason: 'Paste a video link or upload a video first.' }
    const next = source.slice(0, element.start) + heroElement(toId, element.attrs, video) + source.slice(element.end)
    return { ok: true, written: { [file]: next }, note: 'Your video is in.' }
  }
  if (!from || !to || !standIns(from).some(o => o.id === toId)) return { ok: false, reason: 'Those two designs cannot stand in for each other.' }
  const fromModule: LibraryName = from.from ?? 'wyber-sections'
  const toModule: LibraryName = to.from ?? 'wyber-sections'
  if (!imported(source, fromModule).includes(fromId) || source.search(tag(fromId)) < 0) return { ok: false, reason: 'That section is no longer on the page.' }
  if (owns(source, toId, toModule)) return { ok: false, reason: `Your page already has its own "${toId}", so nothing was changed.` }

  let next: string
  if (to.from === 'wyber-immersive') {
    if (heroOnPage(source) !== fromId || !readElement(source, fromId)) return { ok: false, reason: 'Your first screen was written specially, so it cannot be swapped by a button. Ask the chat to use this design.' }
    const done = replaceHero(source, toId, cleanVideo(extras.video))
    if (!done.ok) return done
    next = done.source
  } else {
    next = source.replace(tag(fromId), `<$1${toId}`)
  }
  const folder = (importLine(fromModule).exec(source)?.[3] ?? './x').replace(/[^/]*$/, '')
  next = withoutUnused(withImport(next, toModule, [toId], folder), fromModule, fromId)
  return {
    ok: true,
    written: { [file]: next, ...refreshed(files, toModule, [toId]) },
    note: to.from === 'wyber-immersive' ? (TAKES_VIDEO.has(toId) && !extras.video ? 'Switched. Add your video to bring it to life; until then it shows a moving background or your photo.' : 'Switched. Your words are unchanged.')
      : NEEDS_PICTURE.has(toId) && !NEEDS_PICTURE.has(fromId) ? 'Switched. This design has room for a photo: ask the chat to add one, or add it in Images.' : 'Switched. Your words are unchanged.',
  }
}

/** Where a new block goes: a hero above everything, the rest above the footer or at the end of the page body. */
function insertionPoint(source: string, first: boolean): number {
  if (first) {
    const body = /^[ \t]*<main\b[^>]*>[ \t]*\n/m.exec(source)
    if (body) return body.index + body[0].length
  }
  const footer = /^[ \t]*<(Footer|FooterGiant|FooterSlim)\b/m.exec(source)
  if (footer) return footer.index
  const main = source.lastIndexOf('</main>')
  return main < 0 ? -1 : source.lastIndexOf('\n', main) + 1
}

export function addBlock(files: Files, id: string, extras: BlockExtras = {}): BlockResult {
  const option = GALLERY.find(o => o.id === id)
  if (!option) return { ok: false, reason: 'That block was not found.' }
  if (option.category === 'Header' || option.category === 'Footer') return { ok: false, reason: 'A page has one header and one footer. Swap the one you have instead.' }
  // A SaaS keeps its public page in Site; App only routes between the page and the product.
  const file = ['src/Site.tsx', 'src/App.tsx', 'src/App.jsx'].find(p => p in files)
  if (!file) return { ok: false, reason: 'Blocks can be added to a web page once it is built.' }
  let source = text(files[file])
  if (new RegExp(`<${id}(?![A-Za-z0-9_])`).test(source)) return { ok: false, reason: 'That one is already on your page. Remove it first (Undo, or History) if you want it again.' }
  // In an app with screens, the only shared spot is its frame: a block there would show on every screen.
  if (!/<(Footer|FooterGiant|FooterSlim)\b/.test(source) && /hashchange|<Routes\b|useRoute\(|createBrowserRouter/.test(source)) {
    return { ok: false, reason: 'This is an app with several screens. Ask the chat which screen to put it on.' }
  }
  if (/from ['"]react-native['"]/.test(source)) return { ok: false, reason: 'These blocks are for web pages, not phone apps.' }
  const hero = option.category === 'Video and motion heroes'
  const at = insertionPoint(source, hero)
  if (at < 0) return { ok: false, reason: 'This app has no single page to add to. Ask the chat to place it.' }

  const needed = importsFor(option)
  for (const { module, names } of needed) {
    const clash = names.find(n => !imported(source, module).includes(n) && owns(source, n, module))
    if (clash) return { ok: false, reason: `Your page already has its own "${clash}", so nothing was changed. Ask the chat to place this block.` }
  }

  const video = cleanVideo(extras.video)
  let usage = (extras.usage ?? option.usage).replace(/image="HERO_PHOTO"/g, photoFor(extras.topic))
  if (video && TAKES_VIDEO.has(id)) usage = usage.replace(`<${id} `, `<${id} video=${JSON.stringify(video)} `)
  source = source.slice(0, at) + `      {/* ${option.label}: these words are yours to check */}\n      ${usage}\n` + source.slice(at)

  const written: Record<string, string> = {}
  for (const { module, names } of needed) {
    source = withImport(source, module, names)
    Object.assign(written, refreshed(files, module, names))
  }
  written[file] = source
  return { ok: true, written, note: hero ? 'Added at the top of your page. Check the words, then publish.' : 'Added near the bottom of your page (scroll down in the preview). Check the words, then publish.' }
}
