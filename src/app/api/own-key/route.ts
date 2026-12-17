import { rateLimitDb } from '@/lib/rate-limit-db'
import { NextRequest, NextResponse } from 'next/server'
import { createClient, createServiceClient } from '@/lib/supabase/server'
import { ownKeyEnabled } from '@/lib/own-key'
import { BEDROCK_DEFAULT_URL, PROVIDERS, endpointFor, listModels, loadOwnModel, looksLikeKeyFor, looksLikeModelId, providerById, saveOwnModel, type ProviderId } from '@/lib/own-model'

// Saving the signed-in user's own AI: the provider, their key and the model. Answers "not found" while the feature is off.
// The key is never sent back: only its last four characters, the provider and the model.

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
  const own = data ? await loadOwnModel(access.db, access.user.id, true, true) : null
  return NextResponse.json({
    saved: !!data, hint: data?.hint ?? null, paused: own?.paused === true,
    provider: own?.provider ?? null, model: own?.model ?? null,
    providers: PROVIDERS.map(p => ({ id: p.id, label: p.label, needsAddress: p.id === 'custom' || p.id === 'bedrock', defaultAddress: p.id === 'bedrock' ? BEDROCK_DEFAULT_URL : '', keyHint: p.keyHint })),
  })
}

// PUT { provider, key, model?, baseUrl?, check?: true }
// With check: only asks the provider for its list of models (proves the key works) and returns it. Without: saves.
export async function PUT(req: NextRequest) {
  const access = await guard()
  if (access.error) return access.error
  if (!(await rateLimitDb(`own-key:${access.user.id}`, 20, 600_000)).allowed) return NextResponse.json({ error: 'Too many attempts. Wait a few minutes.' }, { status: 429 })
  const b = (await req.json().catch(() => null)) ?? {}
  // "Change the model" on an already saved key: the provider, key and address come from what is saved, so the key is not pasted again.
  const saved = b.useSaved ? await loadOwnModel(access.db, access.user.id, true, true) : null
  if (b.useSaved && !saved) return NextResponse.json({ error: 'No saved key to use.' }, { status: 400 })
  const provider = (saved?.provider ?? String(b.provider ?? 'anthropic')) as ProviderId
  const key = saved?.key ?? String(b.key ?? '').trim()
  const model = String(b.model ?? '').trim()
  const baseUrl = saved?.baseUrl ?? String(b.baseUrl ?? '').trim()
  const info = providerById(provider)
  if (!info) return NextResponse.json({ error: 'Unknown provider.' }, { status: 400 })
  if (!looksLikeKeyFor(provider, key)) return NextResponse.json({ error: `That does not look like a ${info.label.split(' (')[0]} API key.` }, { status: 400 })
  if ((provider === 'custom' || provider === 'bedrock') && !endpointFor({ provider, baseUrl })) {
    return NextResponse.json({ error: provider === 'bedrock' ? 'Use your Bedrock address, for example https://bedrock-mantle.us-east-1.api.aws/v1' : 'The address must be a public https:// address.' }, { status: 400 })
  }

  const listed = await listModels({ provider, key, baseUrl })
  if (listed.status === 'no') return NextResponse.json({ error: `${info.label.split(' (')[0]} did not accept that key.` }, { status: 400 })
  if (listed.status === 'unknown') return NextResponse.json({ error: `Could not check the key with ${info.label.split(' (')[0]}. Try again.` }, { status: 502 })
  if (b.check) return NextResponse.json({ ok: true, models: listed.models })

  if (provider !== 'anthropic' && !model) return NextResponse.json({ error: 'Choose a model first.' }, { status: 400 })
  if (model && !looksLikeModelId(model)) return NextResponse.json({ error: 'That model name is not valid.' }, { status: 400 })
  // Claude's own list is complete, so a name that is not on it would only fail every build later.
  if (provider === 'anthropic' && model && listed.models.length > 0 && !listed.models.includes(model)) {
    return NextResponse.json({ error: 'That model is not available on your Claude account. Pick one from the list.' }, { status: 400 })
  }
  try {
    if (!(await saveOwnModel(access.db, access.user.id, { provider, key, model, baseUrl: provider === 'custom' || provider === 'bedrock' ? baseUrl : undefined, paused: saved?.paused === true }))) throw new Error('save failed')
  } catch {
    return NextResponse.json({ error: 'Could not save the key safely.' }, { status: 500 })
  }
  return NextResponse.json({ saved: true, hint: `…${key.slice(-4)}`, provider, model })
}

// PATCH { paused: boolean }: pause or resume the saved key without removing it. While paused, builds use WyberAi credits.
export async function PATCH(req: NextRequest) {
  const access = await guard()
  if (access.error) return access.error
  if (!(await rateLimitDb(`own-key-pause:${access.user.id}`, 30, 600_000)).allowed) return NextResponse.json({ error: 'Too many attempts. Wait a few minutes.' }, { status: 429 })
  const b = (await req.json().catch(() => null)) ?? {}
  if (typeof b.paused !== 'boolean') return NextResponse.json({ error: 'Say whether to pause or resume.' }, { status: 400 })
  const saved = await loadOwnModel(access.db, access.user.id, true, true)
  if (!saved) return NextResponse.json({ error: 'No saved key.' }, { status: 404 })
  if (!(await saveOwnModel(access.db, access.user.id, { ...saved, paused: b.paused }))) return NextResponse.json({ error: 'Could not change that.' }, { status: 500 })
  return NextResponse.json({ saved: true, paused: b.paused })
}

export async function DELETE() {
  const access = await guard()
  if (access.error) return access.error
  const { error } = await access.db.from('user_ai_keys').delete().eq('user_id', access.user.id)
  return error ? NextResponse.json({ error: 'Could not remove the key.' }, { status: 500 }) : NextResponse.json({ saved: false })
}
