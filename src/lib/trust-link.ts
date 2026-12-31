// The private address of an app's safety-check page. It exists only for the owner to hand out: the address carries a
// signature made with TRUST_PAGE_SECRET, so it cannot be guessed or made for someone else's project. No secret, no pages.
import { createHmac, timingSafeEqual } from 'node:crypto'

export const trustOn = () => (process.env.TRUST_PAGE_SECRET ?? '').length >= 16

const sign = (projectId: string) => createHmac('sha256', process.env.TRUST_PAGE_SECRET!).update(`trust:${projectId}`).digest('base64url').slice(0, 32)

export const trustToken = (projectId: string) => `${projectId}.${sign(projectId)}`

export function projectFromTrustToken(token: string): string | null {
  if (!trustOn()) return null
  const [id, mac, extra] = token.split('.')
  if (extra !== undefined || !/^[0-9a-f-]{36}$/i.test(id ?? '') || !mac) return null
  const want = sign(id)
  return mac.length === want.length && timingSafeEqual(Buffer.from(mac), Buffer.from(want)) ? id : null
}

export interface Check { name: string; result: 'passed' | 'attention' | 'not checked'; when?: string }

/** Only whether each check passed. Which table or file is at fault is for the owner, not for whoever has this address. */
export function trustChecks(input: { keysFound: number; scan?: { critical_count: number; reachable: boolean; created_at: string } | null }): Check[] {
  const { keysFound, scan } = input
  return [
    { name: 'No passwords or secret keys written into the app’s code', result: keysFound ? 'attention' : 'passed' },
    {
      name: 'Database rules stop visitors reading or changing what they should not',
      result: !scan || !scan.reachable ? 'not checked' : scan.critical_count ? 'attention' : 'passed',
      when: scan?.reachable ? scan.created_at.slice(0, 10) : undefined,
    },
  ]
}
