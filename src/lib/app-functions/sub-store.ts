// The Supabase version of the subscription store (the interface is in subscriptions.ts; tests use an in-memory one). Server only.
import type { SubStore } from './subscriptions'
import { announceSubscription } from '@/lib/notifications/events'

const COLS = 'id, project_id, order_id, provider, provider_ref, item_key, item_name, amount, currency, billing, email, status, cancel_at_period_end, current_period_end'

/* eslint-disable @typescript-eslint/no-explicit-any */
export function supabaseSubStore(db: any, decrypt: (v: string) => string): SubStore {
  return {
    async find(projectId, provider, ref) {
      const { data, error } = await db.from('app_subscriptions').select(COLS).eq('project_id', projectId).eq('provider', provider).eq('provider_ref', ref).maybeSingle()
      // An unreadable table must not look like "no subscription": that would record a second one or lose a cancellation.
      if (error) throw new Error('subscriptions could not be read')
      return data ?? null
    },
    async insert(row) {
      const { error } = await db.from('app_subscriptions').upsert(row, { onConflict: 'project_id,provider,provider_ref', ignoreDuplicates: true })
      if (error) throw new Error('subscription could not be saved')
    },
    async update(id, patch) {
      const { error } = await db.from('app_subscriptions').update({ ...patch, updated_at: new Date().toISOString() }).eq('id', id)
      if (error) throw new Error('subscription could not be updated')
      if (patch.status === 'cancelled' || patch.status === 'past_due') await announceSubscription(db, id, patch.status)
    },
    async forMember(projectId, email) {
      // Exact match on the stored lower-case address: a pattern match would let "_" in an address match other people.
      const { data } = await db.from('app_subscriptions').select(COLS).eq('project_id', projectId).eq('email', email.toLowerCase()).order('created_at', { ascending: false }).limit(20)
      return data ?? []
    },
    async memberSignIn(projectId) {
      const { data: project } = await db.from('projects').select('user_id').eq('id', projectId).maybeSingle()
      if (!project) return null
      const { data } = await db.from('project_connectors').select('api_key, config').eq('project_id', projectId).eq('user_id', project.user_id).eq('service', 'supabase').maybeSingle()
      const url = String(data?.config?.url ?? '').replace(/\/$/, '')
      if (!url || !data?.api_key) return null
      let anonKey = String(data.api_key)
      if (anonKey.split(':').length === 3) { try { anonKey = decrypt(anonKey) } catch { return null } }
      return { url, anonKey }
    },
  }
}
