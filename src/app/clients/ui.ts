import type React from 'react'

export const SKY = 'var(--app-accent)'

export const inputStyle: React.CSSProperties = {
  width: '100%', boxSizing: 'border-box', background: 'var(--app-surface)', border: '1px solid var(--app-line-2)',
  borderRadius: 9, padding: '10px 14px', fontSize: 14, color: 'var(--app-text)', outline: 'none', fontFamily: 'inherit',
}
export const labelStyle: React.CSSProperties = { display: 'block', fontSize: 12, fontWeight: 600, color: 'var(--app-text-2)', marginBottom: 6, textTransform: 'uppercase', letterSpacing: '0.05em' }
export const sectionTitle: React.CSSProperties = { fontSize: 12, fontWeight: 700, color: 'var(--app-text-3)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 10 }
export const ghostBtn: React.CSSProperties = { fontSize: 12, color: 'var(--app-text-3)', background: 'none', border: '1px solid var(--app-line)', borderRadius: 7, padding: '6px 10px', cursor: 'pointer', fontFamily: 'inherit' }
export const primaryBtn: React.CSSProperties = { padding: '8px 16px', borderRadius: 9, background: SKY, border: 'none', color: 'var(--app-on-solid)', fontSize: 13, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' }
export const dangerText: React.CSSProperties = { fontSize: 12, color: 'var(--app-bad)', background: 'none', border: 'none', cursor: 'pointer', padding: 0, fontFamily: 'inherit' }

export function ago(iso: string | null | undefined): string {
  if (!iso) return ''
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000)
  if (s < 90) return 'just now'
  if (s < 3600) return `${Math.round(s / 60)} min ago`
  if (s < 86400) return `${Math.round(s / 3600)} h ago`
  return `${Math.round(s / 86400)} d ago`
}

/** Sends a tiny JSON request and returns the parsed body with an ok flag. */
export async function api(method: string, url: string, body?: unknown): Promise<{ ok: boolean; data: Record<string, any> }> { // eslint-disable-line @typescript-eslint/no-explicit-any
  const res = await fetch(url, { method, headers: body === undefined ? undefined : { 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) })
  const data = await res.json().catch(() => ({}))
  return { ok: res.ok, data }
}
