// The handler's storage, on the separate Supabase project (schema.sql). Server only: it holds the service key.
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import type { Store } from './handler'

export const appCloudClient = (): SupabaseClient =>
  createClient(process.env.APP_CLOUD_SUPABASE_URL!, process.env.APP_CLOUD_SERVICE_KEY!, { auth: { persistSession: false, autoRefreshToken: false } })

const must = <T extends { error: { message: string } | null }>(r: T): T => { if (r.error) throw new Error(r.error.message); return r }
const time = (ms: number) => new Date(ms).toISOString()

export function supabaseStore(db: SupabaseClient): Store {
  return {
    async isMember(projectId, email) {
      return !!must(await db.from('app_members').select('email').eq('project_id', projectId).eq('email', email).maybeSingle()).data
    },
    async code(projectId, email) {
      const d = must(await db.from('app_codes').select('*').eq('project_id', projectId).eq('email', email).maybeSingle()).data
      return d ? { hash: d.code_hash, expires: Date.parse(d.expires_at), tries: d.tries } : null
    },
    async saveCode(projectId, email, code) {
      if (!code) must(await db.from('app_codes').delete().eq('project_id', projectId).eq('email', email))
      else must(await db.from('app_codes').upsert({ project_id: projectId, email, code_hash: code.hash, expires_at: time(code.expires), tries: code.tries }))
    },
    async session(id) {
      const { data } = await db.from('app_sessions').select('*').eq('id', id).maybeSingle()
      return data ? { id: data.id, projectId: data.project_id, email: data.email, refreshHash: data.refresh_hash, seen: data.seen ?? {}, expires: Date.parse(data.expires_at) } : null
    },
    async saveSession(s) {
      must(await db.from('app_sessions').upsert({ id: s.id, project_id: s.projectId, email: s.email, refresh_hash: s.refreshHash, seen: s.seen, expires_at: time(s.expires) }))
    },
    async endSession(id) { must(await db.from('app_sessions').delete().eq('id', id)) },
    async rows(projectId) {
      return (must(await db.from('app_data').select('key,value,version').eq('project_id', projectId)).data ?? []).map(r => ({ key: r.key, value: r.value, version: Number(r.version) }))
    },
    async write(projectId, key, value, was) {
      if (was === 0) {
        const { error } = await db.from('app_data').insert({ project_id: projectId, key, value })
        if (error && error.code !== '23505') throw new Error(error.message)
        return !error
      }
      const done = must(await db.from('app_data').update({ value, version: was + 1, updated_at: new Date().toISOString() }).eq('project_id', projectId).eq('key', key).eq('version', was).select('key'))
      return !!done.data?.length
    },
    async remove(projectId, key) { must(await db.from('app_data').delete().eq('project_id', projectId).eq('key', key)) },
  }
}
