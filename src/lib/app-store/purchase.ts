// One rule for both paid buttons: a person is charged once per app per action,
// and keeps their credits if the thing they paid for could not be made.

export const APP_STORE_PRICE = 100
export type Action = 'use' | 'build'
export type Status = 'pending' | 'charged' | 'done'
export interface Purchase { status: Status; project_id: string | null; created_at: string }

export interface Ledger {
  find(userId: string, slug: string, action: Action): Promise<Purchase | null>
  /** Inserts a pending row. False when one is already there. */
  claim(userId: string, slug: string, action: Action): Promise<boolean>
  set(userId: string, slug: string, action: Action, patch: Partial<Purchase>): Promise<void>
  drop(userId: string, slug: string, action: Action): Promise<void>
  /** Atomic. Null when the balance is too low. */
  charge(userId: string, amount: number, reason: string): Promise<number | null>
  refund(userId: string, amount: number, reason: string): Promise<void>
}

export type Unlock =
  | { ok: true; projectId: string | null; charged: number }
  | { ok: false; status: number; error: string }

const STALE_MS = 3 * 60_000

export async function unlock(
  ledger: Ledger,
  userId: string,
  slug: string,
  action: Action,
  /** Makes the paid-for thing. Returns a project id for "build", null for "use". */
  deliver: () => Promise<string | null>,
  /** Whether a previously delivered project is still there. */
  stillExists: (projectId: string) => Promise<boolean> = async () => true,
): Promise<Unlock> {
  let row = await ledger.find(userId, slug, action)
  if (row?.status === 'pending') {
    if (Date.now() - Date.parse(row.created_at) < STALE_MS) return { ok: false, status: 409, error: 'This is already being prepared' }
    await ledger.drop(userId, slug, action)
    row = null
  }
  if (row?.status === 'done' && (!row.project_id || (await stillExists(row.project_id)))) {
    return { ok: true, projectId: row.project_id, charged: 0 }
  }

  let charged = 0
  if (!row) {
    if (!(await ledger.claim(userId, slug, action))) return { ok: false, status: 409, error: 'This is already being prepared' }
    const balance = await ledger.charge(userId, APP_STORE_PRICE, `app_store_${action}:${slug}`)
    if (balance === null) {
      await ledger.drop(userId, slug, action)
      return { ok: false, status: 402, error: 'Not enough credits' }
    }
    charged = APP_STORE_PRICE
    await ledger.set(userId, slug, action, { status: 'charged' })
  }

  try {
    const projectId = await deliver()
    await ledger.set(userId, slug, action, { status: 'done', project_id: projectId })
    return { ok: true, projectId, charged }
  } catch {
    if (charged) {
      await ledger.refund(userId, charged, `app_store_refund:${slug}`)
      await ledger.drop(userId, slug, action)
    }
    return { ok: false, status: 500, error: charged ? 'Something went wrong. Your credits were returned.' : 'Something went wrong. Try again.' }
  }
}
