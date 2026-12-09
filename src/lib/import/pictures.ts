// Pictures in an imported web project. Only pictures the code actually uses are brought in. They cannot be stored as
// text, so each is put in picture storage and the code is pointed at its address. No dependencies: the browser uses
// this too, to decide which pictures of a chosen folder to send.

export const PICTURE_EXTS = ['png', 'jpg', 'jpeg', 'gif', 'webp'] as const
export const MAX_PICTURES = 30
export const MAX_PICTURE_BYTES = 2 * 1024 * 1024
export const MAX_ALL_PICTURE_BYTES = 10 * 1024 * 1024

const CODE = /\.(tsx?|jsx?|css|scss|less|html)$/i
const PIC = '(?:png|jpe?g|gif|webp)'

type Stored = { content?: string } | string
const text = (v: Stored | undefined) => (typeof v === 'string' ? v : v?.content ?? '')

/** `kind` says how the reference is written, which decides how it is rewritten. */
export interface Ref { file: string; written: string; kind: 'import' | 'require' | 'string' | 'url'; match: string; name?: string; target: string }

function resolve(from: string, written: string, known: ReadonlySet<string>): string | null {
  const clean = written.split(/[?#]/)[0]
  if (/^(https?:|data:|\/\/)/i.test(clean)) return null
  const join = (parts: string[]) => {
    const out: string[] = []
    for (const p of parts) { if (p === '..') { if (!out.length) return null; out.pop() } else if (p && p !== '.') out.push(p) }
    return out.join('/')
  }
  const dir = from.split('/').slice(0, -1)
  let candidates: (string | null)[]
  if (clean.startsWith('@/') || clean.startsWith('~/')) candidates = [join(['src', ...clean.slice(2).split('/')])]
  else if (clean.startsWith('/')) candidates = [join(['public', ...clean.split('/')]), join(clean.split('/'))]
  else if (clean.startsWith('.')) candidates = [join([...dir, ...clean.split('/')])]
  else candidates = [join([...dir, ...clean.split('/')]), join(['public', ...clean.split('/')]), join(clean.split('/'))]
  return candidates.find((c): c is string => !!c && known.has(c)) ?? null
}

/** Every use, in the code, of a picture that is among `picturePaths`. */
export function pictureRefs(files: Record<string, Stored>, picturePaths: Iterable<string>): Ref[] {
  const known = new Set(picturePaths)
  const out: Ref[] = []
  for (const [file, value] of Object.entries(files)) {
    if (!CODE.test(file)) continue
    const source = text(value)
    const taken: [number, number][] = []
    const add = (m: RegExpMatchArray, kind: Ref['kind'], written: string, name?: string) => {
      const start = m.index ?? 0
      const end = start + m[0].length
      if (taken.some(([a, b]) => start < b && end > a)) return
      const target = resolve(file, written, known)
      if (!target) return
      taken.push([start, end])
      out.push({ file, written, kind, match: m[0], name, target })
    }
    for (const m of source.matchAll(new RegExp(`^[ \\t]*import[ \\t]+([A-Za-z_$][\\w$]*)[ \\t]+from[ \\t]+['"]([^'"\\n]+\\.${PIC})['"][ \\t]*;?`, 'gim'))) add(m, 'import', m[2], m[1])
    for (const m of source.matchAll(new RegExp(`\\brequire\\(\\s*['"]([^'"\\n]+\\.${PIC})['"]\\s*\\)`, 'gi'))) add(m, 'require', m[1])
    for (const m of source.matchAll(new RegExp(`\\burl\\(\\s*(['"]?)([^'"()\\n]+\\.${PIC})\\1\\s*\\)`, 'gi'))) add(m, 'url', m[2])
    // Any other quoted path to a picture, but never the path of an import or export statement (handled above or left alone).
    for (const m of source.matchAll(new RegExp(`(['"])([^'"\\n<>{}]+\\.${PIC})\\1`, 'gi'))) {
      const lineStart = source.lastIndexOf('\n', m.index ?? 0) + 1
      if (/^\s*(import|export)\b[^'"]*\bfrom\b|^\s*import\s*['"]/.test(source.slice(lineStart, (m.index ?? 0) + 1))) continue
      add(m, 'string', m[2])
    }
  }
  return out
}

/** Points the code at the stored pictures. A picture with no address keeps its original reference. */
export function rewritePictures<T extends Record<string, Stored>>(files: T, refs: Ref[], addresses: ReadonlyMap<string, string>): T {
  const out: Record<string, Stored> = { ...files }
  for (const ref of refs) {
    const url = addresses.get(ref.target)
    // Only an ordinary web address is written into code.
    if (!url || !/^https:\/\/[^\s'"()<>\\]+$/.test(url)) continue
    const replacement = ref.kind === 'import' ? `const ${ref.name} = '${url}';`
      : ref.kind === 'require' ? `'${url}'`
        : ref.kind === 'url' ? `url('${url}')`
          : `${ref.match[0]}${url}${ref.match[0]}`
    const value = out[ref.file]
    const next = text(value).split(ref.match).join(replacement)
    out[ref.file] = typeof value === 'string' ? next : { ...value, content: next }
  }
  return out as T
}

/** The file's first bytes must say it is the kind of picture its name claims. */
export function pictureType(path: string, bytes: Uint8Array): string | null {
  const ext = path.slice(path.lastIndexOf('.') + 1).toLowerCase()
  const starts = (...b: number[]) => b.every((v, i) => bytes[i] === v)
  if (ext === 'png' && starts(0x89, 0x50, 0x4e, 0x47)) return 'image/png'
  if ((ext === 'jpg' || ext === 'jpeg') && starts(0xff, 0xd8, 0xff)) return 'image/jpeg'
  if (ext === 'gif' && starts(0x47, 0x49, 0x46, 0x38)) return 'image/gif'
  if (ext === 'webp' && starts(0x52, 0x49, 0x46, 0x46) && bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50) return 'image/webp'
  return null
}

export const isPicturePath = (path: string) => new RegExp(`\\.${PIC}$`, 'i').test(path)

export const pictureNotice = (count: number) =>
  `${count} picture${count === 1 ? ' your app uses' : 's your app uses'} will be added. ${count === 1 ? 'It is' : 'They are'} put in WyberAi’s picture storage, where anyone who has a picture’s exact link can open it.`
