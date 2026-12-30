'use client'
import { useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { DeskShell } from '@/components/desk/DeskShell'
import type { DeskUser } from '@/lib/desk/rules'
import DraftCard, { type DraftView } from './DraftCard'

export default function FollowupsClient({ user, drafts, loadError }: { user: DeskUser; drafts: DraftView[]; loadError: string | null }) {
  const router = useRouter()
  useEffect(() => { const t = setInterval(() => router.refresh(), 60_000); return () => clearInterval(t) }, [router])
  return (
    <DeskShell user={user} active="followups" eyebrow="Waiting for your approval" title="Follow-ups">
      {loadError && <div className="desk-error" role="alert">Drafts could not be loaded: {loadError}. If this is the first run, apply <code>20261231000000_sales_drafts.sql</code>.</div>}
      {!loadError && drafts.length === 0 && <section className="desk-card"><p className="desk-muted">Nothing to approve. Drafts appear here when someone replies, goes quiet, or has a meeting coming.</p></section>}
      {drafts.map(d => <DraftCard key={d.id} draft={d} />)}
    </DeskShell>
  )
}
