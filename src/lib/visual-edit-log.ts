// The record of visual edits made in the preview: what changed, in plain words, and how to take one back. Pure, so it is easy to test.
import { STEP_PX, isColorClass } from './visual-edit-apply'

export type EditKind = 'text' | 'colour' | 'background' | 'size' | 'padding' | 'radius' | 'classes'

export interface EditEntry {
  id: string
  at: number
  kind: EditKind
  /** a sentence a business owner can read */
  label: string
  /** the file the change is in */
  path: string
  /** where in that file the changed piece starts, and what it was and became */
  index: number
  before: string
  after: string
  /** how to show the undo at once in the preview, before the rebuild catches up */
  live?: { selector: string; className?: string; text?: string }
}

type FileVal = string | { content?: string; language?: string }
const textOf = (v: FileVal | undefined): string => (typeof v === 'string' ? v : v?.content ?? '')

/** The one changed region between two versions of a file: everything after the shared start and before the shared end. */
export function changeBetween(oldContent: string, newContent: string): { index: number; before: string; after: string } | null {
  if (oldContent === newContent) return null
  let start = 0
  const max = Math.min(oldContent.length, newContent.length)
  while (start < max && oldContent[start] === newContent[start]) start++
  let endOld = oldContent.length, endNew = newContent.length
  while (endOld > start && endNew > start && oldContent[endOld - 1] === newContent[endNew - 1]) { endOld--; endNew-- }
  return { index: start, before: oldContent.slice(start, endOld), after: newContent.slice(start, endNew) }
}

const WORD: Record<string, string> = {
  h1: 'the headline', h2: 'a heading', h3: 'a heading', h4: 'a heading', h5: 'a heading', h6: 'a heading',
  p: 'a paragraph', a: 'a link', button: 'a button', img: 'a picture', li: 'a list item', span: 'some text', label: 'a label',
  section: 'a section', header: 'the header', footer: 'the footer', nav: 'the menu', div: 'a block', input: 'a field',
}
export const elementWord = (tag: string): string => WORD[tag.toLowerCase()] ?? 'an element'

const clip = (s: string, n = 40) => { const t = s.replace(/\s+/g, ' ').trim(); return t.length > n ? t.slice(0, n - 1) + '…' : t }
const nice = (token: string): string => {
  const arbitrary = /^\[(.*)\]$/.exec(token)
  return arbitrary ? arbitrary[1] : token.replace(/-/g, ' ')
}

export function describeTextEdit(tag: string, oldText: string, newText: string): string {
  const prefix = tag.toLowerCase() === 'h1' ? 'Headline text' : `Text of ${elementWord(tag)}`
  return `${prefix}: "${clip(oldText)}" → "${clip(newText)}"`
}

const tokens = (s: string) => s.split(/\s+/).filter(Boolean)
const diffTokens = (a: string, b: string) => {
  const A = tokens(a), B = tokens(b)
  return { removed: A.filter(t => !B.includes(t)), added: B.filter(t => !A.includes(t)) }
}
const px = (family: string, cls: string | undefined): string | null => {
  const v = cls ? STEP_PX[family]?.[cls] : undefined
  return v === undefined ? null : v === 'full' ? 'full' : String(v)
}

/** A plain-words line for a class change, and which kind it was. */
export function describeClassEdit(tag: string, oldClasses: string, newClasses: string): { kind: EditKind; label: string } {
  const word = elementWord(tag)
  const { removed, added } = diffTokens(oldClasses, newClasses)
  const find = (re: RegExp, list: string[]) => list.find(t => re.test(t))
  const addText = added.find(t => isColorClass('text', t))
  if (addText) {
    const from = removed.find(t => isColorClass('text', t))
    return { kind: 'colour', label: `Text colour of ${word}: ${from ? nice(from.slice(5)) : 'default'} → ${nice(addText.slice(5))}` }
  }
  const addBg = added.find(t => isColorClass('bg', t))
  if (addBg) {
    const from = removed.find(t => isColorClass('bg', t))
    return { kind: 'background', label: `Background of ${word}: ${from ? nice(from.slice(3)) : 'none'} → ${nice(addBg.slice(3))}` }
  }
  const sizeNew = find(/^text-(?:xs|sm|base|lg|xl|[2-9]xl)$/, added), sizeOld = find(/^text-(?:xs|sm|base|lg|xl|[2-9]xl)$/, removed)
  if (sizeNew) return { kind: 'size', label: `Text size of ${word}: ${px('text-size', sizeOld) ?? sizeOld ?? 'default'} → ${px('text-size', sizeNew) ?? sizeNew} px` }
  const padNew = find(/^p-\d/, added), padOld = find(/^p-\d/, removed)
  if (padNew) return { kind: 'padding', label: `Padding of ${word}: ${px('p', padOld) ?? 'none'} → ${px('p', padNew) ?? padNew} px` }
  const radNew = find(/^rounded/, added), radOld = find(/^rounded/, removed)
  if (radNew) return { kind: 'radius', label: `Corner radius of ${word}: ${radOld ?? 'square'} → ${radNew}` }
  return { kind: 'classes', label: `Style of ${word} changed` }
}

let counter = 0
export const newEditId = (): string => `e${Date.now().toString(36)}${(counter++).toString(36)}`

/**
 * Works out the entry for a change just written, from the files before and after. Returns null when nothing changed in that file.
 */
export function entryFor(path: string, filesBefore: Record<string, FileVal>, filesAfter: Record<string, FileVal>, meta: { kind: EditKind; label: string; live?: EditEntry['live'] }): EditEntry | null {
  const change = changeBetween(textOf(filesBefore[path]), textOf(filesAfter[path]))
  if (!change) return null
  return { id: newEditId(), at: Date.now(), kind: meta.kind, label: meta.label, path, ...change, live: meta.live }
}

/** Like entryFor, but finds the changed file itself (the one whose text differs), so it never depends on how a file is named in the store. */
export function entryFromFiles(filesBefore: Record<string, FileVal>, filesAfter: Record<string, FileVal>, meta: { kind: EditKind; label: string; live?: EditEntry['live'] }): EditEntry | null {
  for (const path of Object.keys(filesAfter)) {
    if (textOf(filesBefore[path]) !== textOf(filesAfter[path])) return entryFor(path, filesBefore, filesAfter, meta)
  }
  return null
}

export type UndoResult<T> = { ok: true; files: T } | { ok: false; reason: 'missing-file' | 'changed-since' }

/**
 * Takes one edit back. It only does so when the changed piece is still exactly as the edit left it: if something later changed the same
 * spot (another edit, the AI, the code editor), it says so and changes nothing, rather than guessing.
 */
export function undoEntry<T extends Record<string, FileVal>>(files: T, entry: EditEntry): UndoResult<T> {
  const current = files[entry.path]
  if (current === undefined) return { ok: false, reason: 'missing-file' }
  const text = textOf(current)
  let at = -1
  if (entry.after === '' ? entry.index <= text.length : text.slice(entry.index, entry.index + entry.after.length) === entry.after) at = entry.index
  else if (entry.after && text.split(entry.after).length === 2) at = text.indexOf(entry.after) // moved, but it is still there exactly once
  if (at < 0) return { ok: false, reason: 'changed-since' }
  const next = text.slice(0, at) + entry.before + text.slice(at + entry.after.length)
  const value = typeof current === 'string' ? next : { ...current, content: next }
  return { ok: true, files: { ...files, [entry.path]: value } }
}
