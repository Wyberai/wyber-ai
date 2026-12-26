// The look shared by Social Studio and Competitor watch: the app's own buttons (styles/app-buttons.css) and colour tokens
// (styles/tokens.css), so both follow the theme.
import type { CSSProperties } from 'react'

export const box: CSSProperties = { border: '1px solid var(--app-line)', borderRadius: 14, padding: 12, marginBottom: 10 }
/** Spread on a button: `<button {...small}>`. `main` is the one action that matters in its group. */
export const small = { className: 'app-btn app-sm app-secondary' }
export const main = { className: 'app-btn app-sm' }
export const field: CSSProperties = { width: '100%', padding: '7px 10px', borderRadius: 9, border: '1px solid var(--app-line-2)', background: 'var(--app-sunken)', color: 'var(--app-text)', fontSize: 13, fontFamily: 'inherit', boxSizing: 'border-box' }
export const choice: CSSProperties = { ...field, width: 'auto' }
export const chosen = (on: boolean): CSSProperties => (on ? { borderColor: 'var(--app-accent)', background: 'var(--app-accent-soft)' } : {})
export const note: CSSProperties = { fontSize: 12, color: 'var(--app-text-3)', lineHeight: 1.5 }
export const row: CSSProperties = { display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 8, alignItems: 'center' }
export const credits = (n: number) => `${n} credit${n === 1 ? '' : 's'}`
export const about = (e: { from: number; to: number }) => (e.from === e.to ? `about ${credits(e.to)}` : `about ${e.from} to ${credits(e.to)}`)
