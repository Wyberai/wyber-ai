// The one line that puts the booking pages in front of an app. Kept on its own so that the build step can restore it
// without carrying the booking screens' source.

export const GATE_DIR = 'src/wyber-booking/'
export const ENTRIES = ['src/main.tsx', 'src/main.jsx', 'src/index.tsx', 'src/index.jsx']
export const GATE_IMPORT = "import BookingGate from './wyber-booking/BookingGate';\n"
export const GATED = '<BookingGate><App /></BookingGate>'

type FileValue = { content?: string; [key: string]: unknown } | string
const text = (v: FileValue | undefined) => (typeof v === 'string' ? v : v?.content ?? '')

/**
 * A later change can rewrite the app's start file and drop the link, leaving the booking pages unreachable. While the
 * screens are still in the project, the link is put back at build time. Removing the screens (which deletes their folder)
 * is how someone gets rid of them. Nothing else is touched, and an unfamiliar start file is left alone.
 */
export function restoreBookingGate<T extends Record<string, FileValue>>(files: T): T {
  if (!(GATE_DIR + 'BookingGate.tsx' in files)) return files
  if (ENTRIES.some(p => text(files[p]).includes('wyber-booking/BookingGate'))) return files
  const entry = ENTRIES.find(p => p in files)
  if (!entry) return files
  const source = text(files[entry])
  if ((source.match(/<App\s*\/>/g) ?? []).length !== 1) return files
  const next = GATE_IMPORT + source.replace(/<App\s*\/>/, GATED)
  const value = files[entry]
  return { ...files, [entry]: typeof value === 'string' ? next : { ...value, content: next } }
}
