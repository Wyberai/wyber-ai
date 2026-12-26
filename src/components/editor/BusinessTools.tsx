'use client'
// What a business owner needs to run the thing, in one place and in plain words. Before this, most of it sat in Developer mode only.
import { AddLogin } from './AddLogin'
import { AppCloudCard } from './AppCloudCard'
import { ErrorBoundary } from '@/components/shared/ErrorBoundary'
import { voiceEntryOffered, voicePrompt } from '@/lib/voice-entry/entry'
import { useEditorStore } from '@/store/editor'
import { appCloudOffered, usesAppCloud } from '@/lib/app-cloud/config'
import { hasLogin } from '@/lib/login-kit/install'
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
  const files = useEditorStore(s => s.files)
  const builtIn = appCloudOffered() && usesAppCloud(files, projectId)
  // Offered only to an app that has no database of the owner's own already.
  const offer = appCloudOffered() && (builtIn || !hasLogin(files as never))
  return (
    <div style={{ padding: 12, fontSize: 13 }}>
      {offer && <ErrorBoundary fallbackMessage="The built-in database is unavailable right now."><AppCloudCard projectId={projectId} on={builtIn} /></ErrorBoundary>}
      {!builtIn && <AddLogin projectId={projectId} />}
      {voiceEntryOffered() && Object.keys(files).length > 0 && (
        <button type="button" style={row} onClick={() => window.dispatchEvent(new CustomEvent('wyber:chat-prompt', { detail: voicePrompt() }))}>
          <span style={{ display: 'block', fontWeight: 700 }}>Speak the entry</span>
          <span style={{ display: 'block', fontSize: 12, color: 'var(--ide-text3)', lineHeight: 1.45 }}>Say &quot;Ramesh, two cans, paid hundred&quot; and check the entry before saving. Uses a normal edit.</span>
        </button>
      )}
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
