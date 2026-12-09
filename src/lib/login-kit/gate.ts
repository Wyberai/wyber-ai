// The one line that puts sign-in in front of a web app. Kept on its own so the build step can restore it without carrying the screens' source.
import { ENTRIES } from '../backend-kit/gate'

export const LOGIN_DIR = 'src/wyber-login/'
export const LOGIN_IMPORT = "import LoginGate from './wyber-login/LoginGate';\n"
export const LOGIN_GATED = '<LoginGate><App /></LoginGate>'

type FileValue = { content?: string; [key: string]: unknown } | string
const text = (v: FileValue | undefined) => (typeof v === 'string' ? v : v?.content ?? '')

/** A later change can rewrite the start file and drop the sign-in, which would quietly open a locked app. While the screens are there, it is put back. */
export function restoreLoginGate<T extends Record<string, FileValue>>(files: T): T {
  if (!(LOGIN_DIR + 'LoginGate.tsx' in files)) return files
  if (ENTRIES.some(p => text(files[p]).includes('wyber-login/LoginGate'))) return files
  const entry = ENTRIES.find(p => p in files)
  if (!entry) return files
  const source = text(files[entry])
  if ((source.match(/<App\s*\/>/g) ?? []).length !== 1) return files
  const next = LOGIN_IMPORT + source.replace(/<App\s*\/>/, LOGIN_GATED)
  const value = files[entry]
  return { ...files, [entry]: typeof value === 'string' ? next : { ...value, content: next } }
}
