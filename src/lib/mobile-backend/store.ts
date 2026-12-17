// What the phone-app backend needs from a database, as an interface (the handler is tested against an in-memory copy), and the Supabase version.
export interface UserRow { id: string; email: string; password_hash: string }
export interface RecordRow { entity: string; id: string; data: Record<string, unknown>; deleted: boolean; updated_at: string }
export interface ProjectRow { id: string; user_id: string; project_type: string | null; files: Record<string, unknown> | null }

export interface BackendStore {
  project(id: string): Promise<ProjectRow | null>
  findUser(projectId: string, email: string): Promise<UserRow | null>
  getUser(projectId: string, userId: string): Promise<UserRow | null>
  createUser(projectId: string, email: string, hash: string): Promise<UserRow | null>
  countUsers(projectId: string): Promise<number>
  deleteUser(projectId: string, userId: string): Promise<void>
  pull(projectId: string, userId: string, since: string | null, limit: number): Promise<RecordRow[]>
  countRecords(projectId: string, userId: string): Promise<number>
  upsert(projectId: string, userId: string, rows: { entity: string; id: string; data: Record<string, unknown>; deleted: boolean }[]): Promise<string>
  savePushToken(projectId: string, userId: string, token: string, platform: string): Promise<void>
  pushTokens(projectId: string): Promise<string[]>
  ownerSecrets(ownerId: string, names: string[]): Promise<Record<string, string>>
}

/* eslint-disable @typescript-eslint/no-explicit-any */
export function supabaseStore(db: any, decrypt: (v: string) => string): BackendStore {
  return {
    async project(id) {
      const { data } = await db.from('projects').select('id, user_id, project_type, files').eq('id', id).maybeSingle()
      return data ?? null
    },
    async findUser(projectId, email) {
      const { data } = await db.from('mobile_app_users').select('id, email, password_hash').eq('project_id', projectId).ilike('email', email.replace(/[%_]/g, m => '\\' + m)).maybeSingle()
      return data ?? null
    },
    async getUser(projectId, userId) {
      const { data } = await db.from('mobile_app_users').select('id, email, password_hash').eq('project_id', projectId).eq('id', userId).maybeSingle()
      return data ?? null
    },
    async createUser(projectId, email, hash) {
      const { data, error } = await db.from('mobile_app_users').insert({ project_id: projectId, email, password_hash: hash }).select('id, email, password_hash').single()
      return error ? null : data
    },
    async countUsers(projectId) {
      const { count } = await db.from('mobile_app_users').select('id', { count: 'exact', head: true }).eq('project_id', projectId)
      return count ?? 0
    },
    async deleteUser(projectId, userId) { await db.from('mobile_app_users').delete().eq('project_id', projectId).eq('id', userId) },
    async pull(projectId, userId, since, limit) {
      let q = db.from('mobile_app_records').select('entity, id, data, deleted, updated_at').eq('project_id', projectId).eq('user_id', userId)
      if (since) q = q.gt('updated_at', since)
      const { data } = await q.order('updated_at', { ascending: true }).limit(limit)
      return data ?? []
    },
    async countRecords(projectId, userId) {
      const { count } = await db.from('mobile_app_records').select('id', { count: 'exact', head: true }).eq('project_id', projectId).eq('user_id', userId).eq('deleted', false)
      return count ?? 0
    },
    async upsert(projectId, userId, rows) {
      const now = new Date().toISOString()
      if (rows.length) {
        const { error } = await db.from('mobile_app_records').upsert(rows.map(r => ({ project_id: projectId, user_id: userId, entity: r.entity, id: r.id, data: r.data, deleted: r.deleted, updated_at: now })), { onConflict: 'project_id,user_id,entity,id' })
        if (error) throw new Error('save failed')
      }
      return now
    },
    async savePushToken(projectId, userId, token, platform) {
      await db.from('mobile_push_tokens').upsert({ project_id: projectId, user_id: userId, token, platform, updated_at: new Date().toISOString() }, { onConflict: 'project_id,token' })
    },
    async pushTokens(projectId) {
      const { data } = await db.from('mobile_push_tokens').select('token').eq('project_id', projectId).limit(1000)
      return (data ?? []).map((r: { token: string }) => r.token)
    },
    async ownerSecrets(ownerId, names) {
      const { data } = await db.from('user_secrets').select('name, value_encrypted').eq('user_id', ownerId).in('name', names)
      const out: Record<string, string> = {}
      for (const r of data ?? []) { try { out[r.name] = decrypt(r.value_encrypted) } catch { /* unreadable: treated as not saved */ } }
      return out
    },
  }
}
