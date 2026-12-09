// A user's own Claude key. SWITCHED OFF unless BYO_KEY=on, and not yet used by builds: what someone pays in credits
// when their own key does the work has not been decided, and using the key while still charging as usual would bill
// them twice. This stores and checks the key so that builds can be connected once that is settled. The two models stay
// as they are; a key changes who pays Anthropic, not which model is used. Server only.

import { decrypt, encrypt } from './secrets-crypto'

export const ownKeyEnabled = (): boolean => process.env.BYO_KEY === 'on'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = { from: (table: string) => any }

export const looksLikeAnthropicKey = (key: string): boolean => /^sk-ant-[A-Za-z0-9_-]{20,300}$/.test(key)

export const keyHint = (key: string): string => `…${key.slice(-4)}`

/** Asks Anthropic whether the key works, by listing models, which costs nothing. */
export async function anthropicAccepts(key: string, fetchImpl: typeof fetch = fetch): Promise<'yes' | 'no' | 'unknown'> {
  try {
    const res = await fetchImpl('https://api.anthropic.com/v1/models?limit=1', { headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01' }, signal: AbortSignal.timeout(10_000) })
    if (res.ok) return 'yes'
    return res.status === 401 || res.status === 403 ? 'no' : 'unknown'
  } catch {
    return 'unknown'
  }
}

export async function saveOwnKey(db: Db, userId: string, key: string): Promise<boolean> {
  const { error } = await db.from('user_ai_keys').upsert({ user_id: userId, anthropic_key_encrypted: encrypt(key), hint: keyHint(key), updated_at: new Date().toISOString() }, { onConflict: 'user_id' })
  return !error
}

/** The saved key, or null. Always null while the feature is switched off. */
export async function loadOwnKey(db: Db, userId: string): Promise<string | null> {
  if (!ownKeyEnabled() || !userId) return null
  const { data } = await db.from('user_ai_keys').select('anthropic_key_encrypted').eq('user_id', userId).maybeSingle()
  if (!data?.anthropic_key_encrypted) return null
  try { return decrypt(data.anthropic_key_encrypted) } catch { return null }
}
