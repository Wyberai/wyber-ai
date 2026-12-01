import { NextRequest, NextResponse } from 'next/server'
import { createClient, createServiceClient } from '@/lib/supabase/server'
import { rateLimit } from '@/lib/rate-limit'
import { anthropicAccepts, looksLikeAnthropicKey, ownKeyEnabled, saveOwnKey } from '@/lib/own-key'

// Saving the signed-in user's own Claude key. Answers "not found" while the feature is off. The key is never sent back:
// only its last four characters.

async function guard() {
  if (!ownKeyEnabled()) return { error: NextResponse.json({ error: 'Not found' }, { status: 404 }) }
  const auth = await createClient()
  const { data: { user } } = await auth.auth.getUser()
  if (!user) return { error: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }) }
  return { user, db: createServiceClient() }
}

export async function GET() {
  const access = await guard()
  if (access.error) return access.error
  const { data } = await access.db.from('user_ai_keys').select('hint').eq('user_id', access.user.id).maybeSingle()
  return NextResponse.json({ saved: !!data, hint: data?.hint ?? null })
}

export async function PUT(req: NextRequest) {
  const access = await guard()
  if (access.error) return access.error
  if (!rateLimit(`own-key:${access.user.id}`, 10, 600_000).allowed) return NextResponse.json({ error: 'Too many attempts. Wait a few minutes.' }, { status: 429 })
  const key = String((await req.json().catch(() => null))?.key ?? '').trim()
  if (!looksLikeAnthropicKey(key)) return NextResponse.json({ error: 'That does not look like a Claude API key.' }, { status: 400 })
  const accepted = await anthropicAccepts(key)
  if (accepted === 'no') return NextResponse.json({ error: 'Anthropic did not accept that key.' }, { status: 400 })
  if (accepted === 'unknown') return NextResponse.json({ error: 'Could not check the key with Anthropic. Try again.' }, { status: 502 })
  try {
    if (!(await saveOwnKey(access.db, access.user.id, key))) throw new Error('save failed')
  } catch {
    return NextResponse.json({ error: 'Could not save the key safely.' }, { status: 500 })
  }
  return NextResponse.json({ saved: true, hint: `…${key.slice(-4)}` })
}

export async function DELETE() {
  const access = await guard()
  if (access.error) return access.error
  const { error } = await access.db.from('user_ai_keys').delete().eq('user_id', access.user.id)
  return error ? NextResponse.json({ error: 'Could not remove the key.' }, { status: 500 }) : NextResponse.json({ saved: false })
}
