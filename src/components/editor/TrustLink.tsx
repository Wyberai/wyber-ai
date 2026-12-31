'use client'
// Copies the address of the app's safety-check page. Off unless NEXT_PUBLIC_TRUST_PAGE=on (with TRUST_PAGE_SECRET set).
import { useState } from 'react'

export const TRUST_PAGE_ON = process.env.NEXT_PUBLIC_TRUST_PAGE === 'on'

export function TrustLink({ projectId }: { projectId: string }) {
  const [said, setSaid] = useState('')
  const get = async () => {
    try {
      const res = await fetch(`/api/projects/${projectId}/trust`)
      const data = await res.json().catch(() => ({}))
      if (!res.ok || !data.url) throw new Error()
      // Where copying is blocked the address is shown to be copied by hand.
      setSaid(await navigator.clipboard.writeText(data.url).then(() => 'Link copied. Anyone who has it can see the results.', () => data.url))
    } catch { setSaid('The link could not be made.') }
  }
  return (
    <div style={{ padding: '8px 14px', fontSize: 12, color: 'var(--ide-text2)' }}>
      <button type="button" onClick={get} style={{ background: 'transparent', border: '1px solid var(--ide-border)', borderRadius: 6, color: 'inherit', cursor: 'pointer', fontSize: 12, padding: '3px 9px' }}>Share safety-check page</button>
      {said && <div role="status" style={{ marginTop: 6, wordBreak: 'break-all' }}>{said}</div>}
    </div>
  )
}
