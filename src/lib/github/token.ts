// A GitHub token can read and change someone's private code, so it is stored encrypted like every other key. Rows saved
// before 8 Dec 2026 hold it as plain text: those are still understood, and sealed the first time they are used.
import { decrypt, encrypt } from '@/lib/secrets-crypto'

const SEALED = /^[A-Za-z0-9+/=]+:[A-Za-z0-9+/=]+:[A-Za-z0-9+/=]+$/

export const sealToken = (token: string): string => encrypt(token)
export const openToken = (stored: string): string => (SEALED.test(stored) ? decrypt(stored) : stored)

type Db = { from: (table: string) => any } // eslint-disable-line @typescript-eslint/no-explicit-any

/** The usable token for a stored value, sealing an old plain one on the way. */
export async function useToken(db: Db, userId: string, stored: string): Promise<string> {
  if (SEALED.test(stored)) return decrypt(stored)
  try {
    await db.from('github_connections').update({ access_token: encrypt(stored) }).eq('user_id', userId).eq('access_token', stored)
  } catch { /* it stays as it was and is tried again next time */ }
  return stored
}
