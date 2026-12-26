// The look shared by Social Studio and Competitor watch.
import type { CSSProperties } from 'react'

export const box: CSSProperties = { border: '1px solid var(--ide-border)', borderRadius: 10, padding: 10, marginBottom: 10 }
export const small: CSSProperties = { padding: '6px 10px', borderRadius: 7, border: '1px solid var(--ide-border)', background: 'none', color: 'var(--ide-text)', fontSize: 12, fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit' }
export const main: CSSProperties = { ...small, background: 'var(--app-accent)', borderColor: 'var(--app-accent)', color: 'var(--app-on-solid)' }
export const field: CSSProperties = { width: '100%', padding: '7px 8px', borderRadius: 8, border: '1px solid var(--ide-border)', background: 'var(--ide-bg, #0d0d14)', color: 'var(--ide-text)', fontSize: 13, fontFamily: 'inherit', boxSizing: 'border-box' }
export const note: CSSProperties = { fontSize: 12, color: 'var(--ide-text3)', lineHeight: 1.5 }
export const row: CSSProperties = { display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 8, alignItems: 'center' }
export const credits = (n: number) => `${n} credit${n === 1 ? '' : 's'}`
export const about = (e: { from: number; to: number }) => (e.from === e.to ? `about ${credits(e.to)}` : `about ${e.from} to ${credits(e.to)}`)
