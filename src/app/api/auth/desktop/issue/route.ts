import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { isChallenge, signCode } from '@/lib/desktop-auth'

// POST { challenge } from the page at /auth/desktop, after the person pressed "Open WyberAi desktop" while signed in here.
// Answers the wyberai:// link that hands a short-lived code to the app. Needs the browser's own sign-in and a same-site request,
// so another website cannot make a signed-in visitor hand out a code.
export async function POST(req: NextRequest) {
  const noStore = { 'Cache-Control': 'no-store' }
  const origin = req.headers.get('origin')
  if (!origin || origin !== new URL(req.url).origin) return NextResponse.json({ error: 'Not allowed.' }, { status: 403, headers: noStore })

  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Sign in first.' }, { status: 401, headers: noStore })

  const { challenge } = await req.json().catch(() => ({} as { challenge?: unknown }))
  if (!isChallenge(challenge)) return NextResponse.json({ error: 'That request did not come from the WyberAi desktop app.' }, { status: 400, headers: noStore })

  const code = signCode({ userId: user.id, challenge })
  return NextResponse.json({ url: `wyberai://auth?code=${encodeURIComponent(code)}`, email: user.email ?? null }, { headers: noStore })
}
