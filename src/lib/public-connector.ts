// What a saved connection looks like when it is sent to the browser. Saved keys are used on the server and never sent back. The one exception is the
// Supabase "anon" (publishable) key, which is public by design: it is written into every app that uses it. A service-role or secret key pasted into that
// place by mistake is not sent back either.

export interface ConnectorRow { id?: string; project_id?: string; service: string; api_key?: string | null; config?: Record<string, unknown> | null; connected_at?: string | null }

/** A Supabase key that must never reach a browser: the new secret form, or a JWT whose role is service_role. */
export function isPrivateSupabaseKey(key: string): boolean {
  if (/^sb_secret_/.test(key)) return true
  const payload = key.split('.')[1]
  if (!payload) return false
  try { return JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')).role === 'service_role' } catch { return false }
}

export function publicConnector(row: ConnectorRow, decryptedKey: () => string | null) {
  const base = { id: row.id, project_id: row.project_id, service: row.service, connected_at: row.connected_at }
  if (row.service !== 'supabase') return { ...base, api_key: null, config: {} }
  const key = decryptedKey()
  const config = (row.config ?? {}) as { url?: string; project_id?: string; project_name?: string }
  return {
    ...base,
    api_key: key && !isPrivateSupabaseKey(key) ? key : null,
    config: { url: config.url, project_id: config.project_id, project_name: config.project_name },
  }
}
