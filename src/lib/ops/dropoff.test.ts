import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { dropoff, draftNote, type Profile } from './dropoff'

const person = (id: string, extra: Partial<Profile> = {}): Profile => ({ id, email: `${id}@example.com`, plan: 'free', credits: 10, created_at: `2026-12-0${id.length}T00:00:00Z`, country: 'IN', ...extra })

describe('where people stop', () => {
  const report = dropoff({
    profiles: [person('a'), person('bb'), person('ccc'), person('dddd'), person('eeeee'), person('ffffff', { plan: 'builder' }), person('us', { email: 'x@wyberai.com' })],
    projects: [{ user_id: 'bb', published_url: null }, { user_id: 'ccc', published_url: null }, { user_id: 'dddd', published_url: 'https://x.test' }, { user_id: 'eeeee', published_url: null }],
    builds: [{ user_id: 'ccc', files_changed: ['src/App.tsx'] }, { user_id: 'bb', files_changed: [] }],
    checkouts: [{ user_id: 'eeeee', converted: false }],
  })

  it('puts each person at the furthest step they reached and leaves our own accounts out', () => {
    expect(report.total).toBe(6)
    const at = Object.fromEntries(report.people.map(p => [p.email.split('@')[0], p.stage]))
    expect(at).toEqual({ a: 'signed-up', bb: 'project', ccc: 'built', dddd: 'published', eeeee: 'checkout', ffffff: 'paid' })
    expect(report.reached.map(r => r.count)).toEqual([6, 5, 4, 3, 2, 1])
  })
  it('drafts one plain question with a way to stop, blaming nobody', () => {
    const note = draftNote(report.people.find(p => p.stage === 'checkout')!, 'https://wyberai.com/unsubscribe?x')
    expect(note.body).toMatch(/held you back/)
    expect(note.body).toContain('unsubscribe')
    expect(note.body).not.toMatch(/sorry|our fault|bug/i)
  })
  it('is for admins only, and offers no way to write to someone who opted out', () => {
    const page = readFileSync('src/app/admin/dropoff/page.tsx', 'utf8')
    expect(page).toContain("if (!isAdminEmail(user.email)) redirect('/dashboard')")
    expect(page).toContain('p.optedOut')
    expect(page).not.toContain('sendEmail')
  })
})
