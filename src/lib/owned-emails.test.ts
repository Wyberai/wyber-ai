import fs from 'node:fs'
import path from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { exclusionFor, type ProfileRow } from './announce/audiences'
import { isOwnedEmail } from './crm/contact'
import { adminPageEmails, ownedEmailsFromEnv } from './owned-emails'

const profile = (email: string): ProfileRow => ({ id: '1', email, full_name: 'Asha Patel', plan: 'free', subscription_status: 'free', email_opt_out: false })
afterEach(() => vi.unstubAllEnvs())

describe('personal addresses come from the environment, not the public repository', () => {
  it('reads OWNED_EMAILS: trimmed, lower-cased, empty entries dropped', () => {
    expect(ownedEmailsFromEnv({ OWNED_EMAILS: ' Pat@Example.org , ,second@example.net ' })).toEqual(['pat@example.org', 'second@example.net'])
    expect(ownedEmailsFromEnv({})).toEqual([])
  })

  it('the CRM treats a listed personal address as the team\'s own, and only an exact match', () => {
    vi.stubEnv('OWNED_EMAILS', 'pat@example.org')
    expect(isOwnedEmail('pat@example.org')).toBe(true)
    expect(isOwnedEmail('PAT@example.org')).toBe(true)
    expect(isOwnedEmail('xpat@example.org')).toBe(false)
    expect(isOwnedEmail('someone.else@example.org')).toBe(false)
  })

  it('without the variable a personal address is an ordinary one, and company addresses are still owned', () => {
    expect(isOwnedEmail('pat@example.org')).toBe(false)
    expect(isOwnedEmail('team@wyberai.com')).toBe(true)
    expect(isOwnedEmail('x@tryreconsignal.com')).toBe(true)
  })

  it('the announcement audience never emails a listed address', () => {
    vi.stubEnv('OWNED_EMAILS', 'pat@example.org')
    expect(exclusionFor(profile('pat@example.org'))).toBe('fake-or-disposable') // example.org is a reserved test domain; see next case for a real-looking one
    vi.stubEnv('OWNED_EMAILS', 'pat@realmail.io')
    expect(exclusionFor(profile('pat@realmail.io'))).toBe('owned')
    expect(exclusionFor(profile('asha@realmail.io'))).toBeNull()
  })

  it('/admin and /admin/challenge: company addresses always, extra ones only from ADMIN_PAGE_EMAILS', () => {
    expect(adminPageEmails({})).toEqual(['hello@wyberai.com', 'sumit@reconsignal.com', 'admin@reconsignal.com'])
    expect(adminPageEmails({ ADMIN_PAGE_EMAILS: 'Pat@Realmail.io' })).toContain('pat@realmail.io')
  })

  it('keeps the admin-page list separate from the support-mode list that can edit any customer project', () => {
    expect(adminPageEmails({ ADMIN_EMAILS: 'pat@realmail.io' })).not.toContain('pat@realmail.io')
  })
})

describe('no personal address sits in the application source or the scripts', () => {
  // Application source and scripts (not tests) must hold no address at a personal provider, apart from obvious placeholders.
  const PLACEHOLDER = /^(you|guest|name|your\.?name|user|me|someone|example|test)$/i
  const PERSONAL = /([A-Za-z0-9._+-]+)@(gmail|yahoo|hotmail|outlook|icloud|proton(?:mail)?|rediffmail|live)\.(?:com|me|in)\b/gi
  const walk = (dir: string): string[] => fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => {
    const p = path.join(dir, e.name)
    if (e.isDirectory()) return e.name === 'node_modules' || e.name === '.next' ? [] : walk(p)
    return /\.(ts|tsx|js|jsx|mjs|json|md)$/.test(e.name) && !/\.test\./.test(e.name) ? [p] : []
  })
  it('has no real-looking personal address (use OWNED_EMAILS or a placeholder)', () => {
    const found: string[] = []
    for (const f of [...walk('src'), ...walk('scripts')]) {
      const text = fs.readFileSync(f, 'utf8')
      for (const m of text.matchAll(PERSONAL)) if (!PLACEHOLDER.test(m[1])) found.push(`${f}: ${m[1].slice(0, 2)}***@${m[2]}`)
    }
    expect(found).toEqual([])
  })
})
