import { NextRequest, NextResponse } from 'next/server'
import { createClient, createServiceClient } from '@/lib/supabase/server'
import { rateLimit } from '@/lib/rate-limit'
import { ownKeyEnabled } from '@/lib/own-key'
import { HOSTS, checkNetlify, checkVercel, hostEnabled, isHost, loadHosting, saveHosting, teamIdLooksRight, tokenLooksRight } from '@/lib/own-hosting'

// Saving the signed-in person's own hosting token (Vercel). Answers "not found" while the own-keys feature is off. The token is never
// sent back: only its last four characters and the account name.

async function guard() {
  if (!ownKeyEnabled()) return { error: NextResponse.json({ error: 'Not found' }, { status: 404 }) }
  const { data: { user } } = await (await createClient()).auth.getUser()
  if (!user) return { error: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }) }
  return { user, db: createServiceClient() }
}

export async function GET() {
  const a = await guard()
  if (a.error) return a.error
  const { data } = await a.db.from('user_hosting').select('provider, hint').eq('user_id', a.user.id)
  const saved = Object.fromEntries((data ?? []).map((r: { provider: string; hint: string }) => [r.provider, { hint: r.hint }]))
  return NextResponse.json({ hosts: Object.entries(HOSTS).filter(([id]) => hostEnabled(id as keyof typeof HOSTS)).map(([id, h]) => ({ id, label: h.label, tokenUrl: h.tokenUrl, where: h.where, saved: !!saved[id], hint: saved[id]?.hint ?? null })) })
}

// PUT { host, token, teamId?, check?: true }  (with check: only asks the host who the token belongs to; without: saves)
export async function PUT(req: NextRequest) {
  const a = await guard()
  if (a.error) return a.error
  if (!rateLimit(`hosting:${a.user.id}`, 20, 600_000).allowed) return NextResponse.json({ error: 'Too many attempts. Wait a few minutes.' }, { status: 429 })
  const b = (await req.json().catch(() => null)) ?? {}
  const host = b.host ?? 'vercel'
  const token = String(b.token ?? '').trim()
  const teamId = String(b.teamId ?? '').trim()
  if (!isHost(host) || !hostEnabled(host)) return NextResponse.json({ error: 'Unknown hosting service.' }, { status: 400 })
  if (!tokenLooksRight(token)) return NextResponse.json({ error: `That does not look like a ${HOSTS[host].label} token.` }, { status: 400 })
  if (!teamIdLooksRight(teamId)) return NextResponse.json({ error: 'A team id looks like team_ followed by letters and numbers. Leave it empty to use your personal account.' }, { status: 400 })

  if (host === 'netlify') {
    const n = await checkNetlify(token)
    if (n.status === 'no') return NextResponse.json({ error: 'Netlify did not accept that token.' }, { status: 400 })
    if (n.status === 'unknown') return NextResponse.json({ error: 'Could not check the token with Netlify. Try again.' }, { status: 502 })
    if (b.check) return NextResponse.json({ ok: true, username: n.name ?? null, teams: [] })
    if (!(await saveHosting(a.db, a.user.id, host, { token, teamId: '' }))) return NextResponse.json({ error: 'Could not save the token safely.' }, { status: 500 })
    return NextResponse.json({ saved: true, hint: `…${token.slice(-4)}`, username: n.name ?? null })
  }
  const account = await checkVercel(token, teamId)
  if (account.status === 'no') return NextResponse.json({ error: teamId ? `${HOSTS[host].label} did not accept that token for that team.` : `${HOSTS[host].label} did not accept that token.` }, { status: 400 })
  if (account.status === 'unknown') return NextResponse.json({ error: `Could not check the token with ${HOSTS[host].label}. Try again.` }, { status: 502 })
  if (b.check) return NextResponse.json({ ok: true, username: account.username ?? null, teams: account.teams })

  if (!(await saveHosting(a.db, a.user.id, host, { token, teamId }))) return NextResponse.json({ error: 'Could not save the token safely.' }, { status: 500 })
  return NextResponse.json({ saved: true, hint: `…${token.slice(-4)}`, username: account.username ?? null })
}

export async function DELETE(req: NextRequest) {
  const a = await guard()
  if (a.error) return a.error
  const host = new URL(req.url).searchParams.get('host') ?? 'vercel'
  if (!isHost(host)) return NextResponse.json({ error: 'Unknown hosting service.' }, { status: 400 })
  const { error } = await a.db.from('user_hosting').delete().eq('user_id', a.user.id).eq('provider', host)
  // Confirm it is really gone: a deploy must never go on using a token the person removed.
  const stillThere = await loadHosting(a.db, a.user.id, host)
  return error || stillThere ? NextResponse.json({ error: 'Could not remove the token.' }, { status: 500 }) : NextResponse.json({ saved: false })
}
