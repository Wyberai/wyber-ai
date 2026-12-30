'use client'
import Link from 'next/link'
import { DeskShell, showTime, useNow } from '@/components/desk/DeskShell'
import { callQueue, type Why } from '@/lib/desk/work'
import type { DeskUser } from '@/lib/desk/rules'
import type { LeadRow } from '../LeadsClient'
import { QUEUE_KEY } from './NextInQueue'

const WHY: Record<Why, [string, string | undefined]> = { overdue: ['Overdue', 'bad'], today: ['Due today', 'warn'], new: ['Never called', 'info'] }

export default function QueueClient({ user, leads, loadError }: { user: DeskUser; leads: LeadRow[]; loadError: string | null }) {
  const now = useNow()
  const queue = now ? callQueue(leads, now) : []
  // The order is kept for this browser tab, so "Next lead" follows the list as it was when you started.
  const remember = () => sessionStorage.setItem(QUEUE_KEY, JSON.stringify(queue.map(l => l.id)))
  return (
    <DeskShell user={user} active="queue" eyebrow={user.role === 'sdr' ? 'Your leads' : 'Everyone’s leads'} title="Call queue"
      actions={queue[0] && <Link className="desk-btn" data-main="true" href={`/desk/leads/${queue[0].id}`} onClick={remember}>Start calling · {queue.length}</Link>}>
      {loadError && <div className="desk-error" role="alert">The queue could not be loaded: {loadError}</div>}
      <section className="desk-card">
        {!now ? <p className="desk-muted">Loading…</p> : queue.length === 0 ? <p className="desk-muted">Nothing to call right now.</p> : (
          <div className="desk-scroll"><table className="desk-table">
            <thead><tr><th>#</th><th>Lead</th><th>Why now</th><th>Next action</th><th>Due</th><th>Calls</th></tr></thead>
            <tbody>{queue.slice(0, 200).map((l, i) => (
              <tr key={l.id}>
                <td className="desk-sub">{i + 1}</td>
                <td><Link href={`/desk/leads/${l.id}`} onClick={remember}>{l.name}</Link><div className="desk-sub">{l.company}</div></td>
                <td><span className="desk-chip" data-tone={WHY[l.why][1]}>{WHY[l.why][0]}</span></td>
                <td>{l.next_action}</td><td>{showTime(l.next_action_at, now)}</td><td>{l.tries}</td>
              </tr>
            ))}</tbody>
          </table></div>
        )}
      </section>
    </DeskShell>
  )
}
