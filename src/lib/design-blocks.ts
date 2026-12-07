// One-click changes with our own components: swap a page section for another design of the same kind, or add a block to the page.
// Pure text edits on the project's files: no AI, no credits. Anything this cannot do safely is refused, and the screen offers the chat instead.

import { GALLERY, importsFor, type GalleryCategory, type GalleryOption } from './component-gallery'
import { WYBER_SECTIONS_PATH, WYBER_SECTIONS_SOURCE } from './wyber-sections'

type FileValue = { content?: string; [key: string]: unknown } | string
export type Files = Record<string, FileValue>
const text = (v: FileValue | undefined) => (typeof v === 'string' ? v : v?.content ?? '')

/** Designs of one kind take the same words and pictures, so one can stand in for another without losing anything. */
const SWAPPABLE: readonly GalleryCategory[] = ['Header', 'Hero', 'Features', 'Steps', 'About', 'FAQ', 'Call to action', 'Contact', 'Footer']
const NEEDS_PICTURE = new Set(['HeroSplitPhoto', 'HeroFullBleed', 'CtaPhoto'])
const PAGE_FILE = /^src\/(?!wyber-)[^]*\.(tsx|jsx)$/
const SECTIONS_IMPORT = /import\s*\{([^}]*)\}\s*from\s*(['"])((?:\.\.?\/)+wyber-sections)\2;?/

const importedSections = (source: string) => (SECTIONS_IMPORT.exec(source)?.[1] ?? '').split(',').map(s => s.trim()).filter(Boolean)
const tag = (name: string) => new RegExp(`<(/?)${name}(?![A-Za-z0-9_])`, 'g')

export type PlacedSection = { file: string; option: GalleryOption; others: GalleryOption[] }

/** The sections on the page that can be swapped, with the other designs of the same kind. */
export function sectionsOnPage(files: Files): PlacedSection[] {
  const found: (PlacedSection & { at: number })[] = []
  for (const file of Object.keys(files).filter(p => PAGE_FILE.test(p)).sort()) {
    const source = text(files[file])
    for (const name of importedSections(source)) {
      const option = GALLERY.find(o => o.id === name && !o.from && SWAPPABLE.includes(o.category))
      const at = source.search(tag(name))
      if (option && at >= 0) found.push({ file, option, others: GALLERY.filter(o => !o.from && o.category === option.category && o.id !== name), at })
    }
  }
  return found.sort((a, b) => a.file.localeCompare(b.file) || a.at - b.at).map(({ file, option, others }) => ({ file, option, others }))
}

export type BlockResult = { ok: true; written: Record<string, string>; note: string } | { ok: false; reason: string }

/** A site keeps its own copy of the sections; an older copy may not have a newer design. */
function refreshedLibrary(files: Files, names: string[]): Record<string, string> {
  const own = text(files[WYBER_SECTIONS_PATH])
  return own && names.some(n => !own.includes(`export function ${n}(`)) ? { [WYBER_SECTIONS_PATH]: WYBER_SECTIONS_SOURCE } : {}
}

export function swapSection(files: Files, file: string, fromId: string, toId: string): BlockResult {
  const source = text(files[file])
  const from = GALLERY.find(o => o.id === fromId && !o.from)
  const to = GALLERY.find(o => o.id === toId && !o.from)
  if (!from || !to || from.category !== to.category || !SWAPPABLE.includes(to.category)) return { ok: false, reason: 'Those two designs cannot stand in for each other.' }
  const names = importedSections(source)
  if (!names.includes(fromId) || source.search(tag(fromId)) < 0) return { ok: false, reason: 'That section is no longer on the page.' }
  if (new RegExp(`(function|const|class)\\s+${toId}\\b`).test(source)) return { ok: false, reason: `Your page already has its own "${toId}", so nothing was changed.` }
  const body = source.replace(tag(fromId), `<$1${toId}`)
  // The old name stays imported only if something else still uses it.
  const stillUsed = new RegExp(`(?<![A-Za-z0-9_'"])${fromId}(?![A-Za-z0-9_])`).test(body.replace(SECTIONS_IMPORT, ''))
  const nextNames = [...new Set([...names.filter(n => n !== fromId || stillUsed), toId])]
  const next = body.replace(SECTIONS_IMPORT, (_all, _list, quote: string, path: string) => `import { ${nextNames.join(', ')} } from ${quote}${path}${quote}`)
  return {
    ok: true,
    written: { [file]: next, ...refreshedLibrary(files, [toId]) },
    note: NEEDS_PICTURE.has(toId) && !NEEDS_PICTURE.has(fromId) ? 'Switched. This design has room for a photo: ask the chat to add one, or add it in Images.' : 'Switched. Your words are unchanged.',
  }
}

/** Where a new block goes: above the footer, else at the end of the page body. */
function insertionPoint(source: string): number {
  const footer = /^[ \t]*<(Footer|FooterGiant|FooterSlim)\b/m.exec(source)
  if (footer) return footer.index
  const main = source.lastIndexOf('</main>')
  return main < 0 ? -1 : source.lastIndexOf('\n', main) + 1
}

export function addBlock(files: Files, id: string): BlockResult {
  const option = GALLERY.find(o => o.id === id)
  if (!option) return { ok: false, reason: 'That block was not found.' }
  if (option.category === 'Header' || option.category === 'Footer') return { ok: false, reason: 'A page has one header and one footer. Swap the one you have instead.' }
  const file = ['src/App.tsx', 'src/App.jsx'].find(p => p in files)
  if (!file) return { ok: false, reason: 'Blocks can be added to a web page once it is built.' }
  let source = text(files[file])
  if (/from ['"]react-native['"]/.test(source)) return { ok: false, reason: 'These blocks are for web pages, not phone apps.' }
  const at = insertionPoint(source)
  if (at < 0) return { ok: false, reason: 'This app has no single page to add to. Ask the chat to place it.' }

  const module = option.from ?? 'wyber-sections'
  const line = new RegExp(`import\\s*\\{([^}]*)\\}\\s*from\\s*(['"])\\./${module}\\2;?`)
  const have = (line.exec(source)?.[1] ?? '').split(',').map(s => s.trim()).filter(Boolean)
  const wanted = importsFor(option).filter(n => !have.includes(n))
  const elsewhere = wanted.find(n => new RegExp(`import[^;\\n]*\\b${n}\\b[^;\\n]*from|(function|const|class)\\s+${n}\\b`).test(source))
  if (elsewhere) return { ok: false, reason: `Your page already has its own "${elsewhere}", so nothing was changed. Ask the chat to place this block.` }

  source = source.slice(0, at) + `      {/* ${option.label}: sample words, change them to yours */}\n      ${option.usage}\n` + source.slice(at)
  if (wanted.length) {
    source = line.test(source)
      ? source.replace(line, `import { ${[...have, ...wanted].join(', ')} } from './${module}'`)
      : `import { ${wanted.join(', ')} } from './${module}'\n` + source
  }
  return {
    ok: true,
    written: { [file]: source, ...(module === 'wyber-sections' ? refreshedLibrary(files, importsFor(option)) : {}) },
    note: 'Added near the bottom of your page, with sample words. Ask the chat to move it or fill in your own.',
  }
}
