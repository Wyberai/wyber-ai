import { describe, it, expect } from 'vitest'
import { restoreBookingGate } from './gate'
import { addBookingScreens, removeBookingScreens, type ProjectFiles } from './screens'
import { sanitizeFiles } from '@/lib/sanitize-files'

const connection = { url: 'https://abcdefghijklmnopqrst.supabase.co', key: 'sb_publishable_abcdefghij1234', name: 'Salon' }
const text = (files: Record<string, unknown>, p: string) => { const v = files[p] as { content?: string } | string; return typeof v === 'string' ? v : v?.content ?? '' }
const rewritten = "import ReactDOM from 'react-dom/client';\nimport App from './App';\nimport './index.css';\nReactDOM.createRoot(document.getElementById('root')!).render(<App />);\n"
const withScreens = () => {
  const r = addBookingScreens({ 'src/App.tsx': { content: 'export default () => null' } }, connection)
  if (!r.ok) throw new Error(r.reason)
  return r.files
}

describe('booking links after later changes', () => {
  it('are put back when a change rewrites the start file', () => {
    const changed: ProjectFiles = { ...withScreens(), 'src/main.tsx': { content: rewritten } }
    expect(text(restoreBookingGate(changed as never), 'src/main.tsx')).toContain('<BookingGate><App /></BookingGate>')
    expect(text(sanitizeFiles(changed as never), 'src/main.tsx')).toMatch(/<BookingGate>[\s\S]*<App \/>[\s\S]*<\/BookingGate>/)
  })
  it('are put back even when the start file was deleted', () => {
    const changed = { ...withScreens() }
    delete changed['src/main.tsx']
    const built = sanitizeFiles(changed as never)
    expect(text(built, 'src/main.tsx')).toContain('BookingGate')
    expect(text(built, 'src/main.tsx').match(/<BookingGate>/g)).toHaveLength(1)
  })
  it('never doubles a link that is there', () => {
    const files = withScreens()
    expect(restoreBookingGate(files as never)).toBe(files)
  })
  it('stay gone once the screens are removed', () => {
    const removed = removeBookingScreens(withScreens())
    expect(text(sanitizeFiles(removed as never), 'src/main.tsx')).not.toContain('BookingGate')
  })
  it('leave other apps and unfamiliar start files alone', () => {
    const plain = { 'src/App.tsx': 'x', 'src/main.tsx': rewritten }
    expect(restoreBookingGate(plain)).toBe(plain)
    const odd = { ...withScreens(), 'src/main.tsx': "render(<App theme='dark' />)" }
    expect(restoreBookingGate(odd as never)).toBe(odd)
  })
})
