import { redirect } from 'next/navigation'
import Link from 'next/link'
import type { Metadata } from 'next'
import { createClient, createAdminClient } from '@/lib/supabase/server'
import { checkInvite, INVITE_DAYS } from '@/lib/collaborator-invites'

export const metadata: Metadata = { title: 'Team invitation — WyberAi', robots: { index: false, follow: false } }

const PROBLEMS = {
  invalid: 'This invitation link is not valid any more. It may have been removed, or a newer one was sent. Ask the project owner to invite you again.',
  expired: `This invitation is more than ${INVITE_DAYS} days old. Ask the project owner to invite you again.`,
  'wrong-account': 'This invitation was sent to a different email address. Sign out, then sign in with the address that received it and open the link again.',
}

const button = { display: 'inline-block', padding: '11px 22px', borderRadius: 8, border: 'none', background: 'var(--app-accent)', color: 'var(--app-on-solid)', fontSize: 14, fontWeight: 700, cursor: 'pointer', textDecoration: 'none' } as const

// Opening the link changes nothing: accepting is the button, so an email scanner that follows links cannot accept it.
export default async function InvitePage({ params }: { params: Promise<{ id: string; token: string }> }) {
  const { id, token } = await params
  const { data: { user } } = await (await createClient()).auth.getUser()
  if (!user) redirect(`/login?next=${encodeURIComponent(`/invite/${id}/${token}`)}`)

  const invite = await checkInvite(await createAdminClient(), user, id, token)
  if (invite.ok && invite.accepted) redirect(`/project/${invite.projectId}`)

  return (
    <main style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24, background: 'var(--app-bg)', color: 'var(--app-text)' }}>
      <div style={{ width: '100%', maxWidth: 440, background: 'var(--app-raised)', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 14, padding: 28 }}>
        {invite.ok ? (
          <>
            <h1 style={{ fontSize: 20, margin: '0 0 10px' }}>Join {invite.projectName}</h1>
            <p style={{ fontSize: 14, lineHeight: 1.6, color: 'var(--app-text-2)', margin: '0 0 20px' }}>
              {invite.role === 'viewer'
                ? 'You were invited as a viewer: you can open the project and look, but not change it.'
                : 'You were invited as an editor: you can open and change this project. Builds you run use your own credits.'}
            </p>
            <form method="post" action="/api/invites/accept">
              <input type="hidden" name="id" value={id} />
              <input type="hidden" name="token" value={token} />
              <button type="submit" style={button}>Accept invitation</button>
            </form>
          </>
        ) : (
          <>
            <h1 style={{ fontSize: 20, margin: '0 0 10px' }}>Can’t open this invitation</h1>
            <p style={{ fontSize: 14, lineHeight: 1.6, color: 'var(--app-text-2)', margin: '0 0 20px' }}>{PROBLEMS[invite.reason]}</p>
            <Link href="/dashboard" style={button}>Go to your dashboard</Link>
          </>
        )}
      </div>
    </main>
  )
}
