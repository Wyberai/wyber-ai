'use client'
// What a business owner needs to run the thing, in one place and in plain words. Before this, most of it sat in Developer mode only.
import { AddLogin } from './AddLogin'
import { OneClickConnectors } from './OneClickConnectors'
import { TestLinkCard } from './TestLinkCard'

const row = { display: 'block', width: '100%', textAlign: 'left', padding: '10px 12px', borderRadius: 10, border: '1px solid var(--ide-border)', background: 'none', color: 'var(--ide-text)', cursor: 'pointer', fontFamily: 'inherit', marginBottom: 8 } as const

const open = (tab: string) => {
  if (tab === 'actions') { try { sessionStorage.setItem('wyber-focus-action', 'team-crm') } catch { /* private mode */ } }
  window.dispatchEvent(new CustomEvent('wyber-open-panel-tab', { detail: tab }))
}

const GO: { tab: string; title: string; text: string }[] = [
  { tab: 'payments', title: 'Take payments', text: 'Connect your payment account, set prices and see orders.' },
  { tab: 'blocks', title: 'Make it look better', text: 'Video and animated designs you can add in one click.' },
  { tab: 'actions', title: 'Team, customers and a client login', text: 'Staff accounts, a customer list and a page your clients sign in to. Also a full check that you are ready for customers.' },
  { tab: 'security', title: 'Safety check', text: 'Looks for things that could expose your data.' },
]

export function BusinessTools({ projectId }: { projectId: string }) {
  return (
    <div style={{ padding: 12, fontSize: 13 }}>
      <AddLogin projectId={projectId} />
      {GO.map(g => (
        <button key={g.tab} type="button" style={row} onClick={() => open(g.tab)}>
          <span style={{ display: 'block', fontWeight: 700 }}>{g.title}</span>
          <span style={{ display: 'block', fontSize: 12, color: 'var(--ide-text3)', lineHeight: 1.45 }}>{g.text}</span>
        </button>
      ))}
      <div style={{ margin: '0 -14px' }}><OneClickConnectors /></div>
      <TestLinkCard projectId={projectId} />
    </div>
  )
}
