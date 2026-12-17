// What the gateway needs from a database, as an interface (the handler is tested against an in-memory copy) and the Supabase version.
import type { Provider } from './config'
import { announceOrder } from '@/lib/notifications/events'

export type OrderStatus = 'created' | 'paid' | 'failed' | 'mismatch'
export interface OrderRow { id: string; project_id: string; provider: Provider; provider_ref: string | null; item_key: string; item_name: string; quantity: number; amount: number; currency: string; email: string | null; status: OrderStatus; created_at: string; paid_at: string | null }
export interface ProjectRow { id: string; name: string | null; user_id: string; is_public: boolean | null; published_url: string | null; files: Record<string, unknown> | null }
export type NewOrderRow = Pick<OrderRow, 'project_id' | 'provider' | 'item_key' | 'item_name' | 'quantity' | 'amount' | 'currency' | 'email'>

export interface AppFnStore {
  project(id: string): Promise<ProjectRow | null>
  ownerSecrets(ownerId: string, names: string[]): Promise<Record<string, string>>
  createOrder(row: NewOrderRow): Promise<OrderRow | null>
  setProviderRef(orderId: string, ref: string): Promise<void>
  getOrder(projectId: string, orderId: string): Promise<OrderRow | null>
  findOrderByRef(projectId: string, provider: Provider, ref: string): Promise<OrderRow | null>
  /** Only moves an order that is still 'created'. Returns false when it already moved, so a repeated message changes nothing. */
  settle(orderId: string, status: Exclude<OrderStatus, 'created'>): Promise<boolean>
}

const COLS = 'id, project_id, provider, provider_ref, item_key, item_name, quantity, amount, currency, email, status, created_at, paid_at'

/* eslint-disable @typescript-eslint/no-explicit-any */
export function supabaseAppFnStore(db: any, decrypt: (v: string) => string): AppFnStore {
  return {
    async project(id) {
      const { data } = await db.from('projects').select('id, name, user_id, is_public, published_url, files').eq('id', id).maybeSingle()
      return data ?? null
    },
    async ownerSecrets(ownerId, names) {
      const { data } = await db.from('user_secrets').select('name, value_encrypted').eq('user_id', ownerId).in('name', names)
      const out: Record<string, string> = {}
      for (const r of data ?? []) { try { out[r.name] = decrypt(r.value_encrypted) } catch { /* unreadable: treated as not saved */ } }
      return out
    },
    async createOrder(row) {
      const { data, error } = await db.from('app_orders').insert(row).select(COLS).single()
      return error ? null : data
    },
    async setProviderRef(orderId, ref) { await db.from('app_orders').update({ provider_ref: ref }).eq('id', orderId) },
    async getOrder(projectId, orderId) {
      const { data } = await db.from('app_orders').select(COLS).eq('project_id', projectId).eq('id', orderId).maybeSingle()
      return data ?? null
    },
    async findOrderByRef(projectId, provider, ref) {
      const { data } = await db.from('app_orders').select(COLS).eq('project_id', projectId).eq('provider', provider).eq('provider_ref', ref).maybeSingle()
      return data ?? null
    },
    async settle(orderId, status) {
      const { data } = await db.from('app_orders').update({ status, paid_at: status === 'paid' ? new Date().toISOString() : null }).eq('id', orderId).eq('status', 'created').select('id')
      const moved = Array.isArray(data) && data.length > 0
      // The owner hears about money in, and about a payment that needs a look, as it happens. Never throws.
      if (moved) await announceOrder(db, orderId, status)
      return moved
    },
  }
}
