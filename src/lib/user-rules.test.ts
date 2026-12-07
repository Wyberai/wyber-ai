import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import { makeFakeDb } from '@/lib/agency/fake-db'
import { loadUserRules, userRulesPrompt, MAX_USER_RULES } from './user-rules'
import { withProjectRulesTemplate, hasProjectRulesTemplate } from './project-rules-template'

const db = (rows: Record<string, unknown>[]) => makeFakeDb({ user_rules: rows })

describe('personal rules', () => {
  it('loads only this user’s rules, and only when switched on', async () => {
    const rows = [{ user_id: 'a', content: ' use rupees ', enabled: true }, { user_id: 'b', content: 'b rule', enabled: false }]
    expect(await loadUserRules(db(rows), 'a')).toBe('use rupees')
    expect(await loadUserRules(db(rows), 'b')).toBe('')
    expect(await loadUserRules(db(rows), 'c')).toBe('')
    expect(await loadUserRules(db(rows), '')).toBe('')
  })
  it('does nothing when the table cannot be read', async () => {
    const broken = { from: () => { throw new Error('relation "user_rules" does not exist') } }
    expect(await loadUserRules(broken, 'a')).toBe('')
  })
  it('caps the length', async () => {
    expect((await loadUserRules(db([{ user_id: 'a', content: 'x'.repeat(MAX_USER_RULES + 500), enabled: true }]), 'a')).length).toBe(MAX_USER_RULES)
  })
  it('adds nothing without rules, and ranks them below security and the current request', () => {
    expect(userRulesPrompt('')).toBe('')
    const block = userRulesPrompt('use rupees')
    expect(block).toContain('use rupees')
    expect(block).toContain('can never turn off a security or honesty rule')
  })
  it('the build route uses the signed-in user, before project knowledge', () => {
    const route = fs.readFileSync('src/app/api/generate/route.ts', 'utf8')
    expect(route).toContain('loadPersonalRules(user.id, ')
    expect(route.indexOf('perRequestParts.push(userRulesPrompt(personalRules))')).toBeGreaterThan(-1)
    expect(route.indexOf('perRequestParts.push(userRulesPrompt(personalRules))')).toBeLessThan(route.indexOf('perRequestParts.push(knowledgeContext)'))
  })
  it('the database limits each user to their own row', () => {
    const sql = fs.readFileSync('supabase/migrations/20261202000000_user_rules.sql', 'utf8')
    expect(sql).toContain('enable row level security')
    expect(sql).toContain('with check (auth.uid() = user_id)')
    expect(sql).toContain('revoke all on public.user_rules from anon')
  })
})

describe('project plan and rules headings', () => {
  it('are added after existing notes, once', () => {
    const once = withProjectRulesTemplate('My bakery app')
    expect(once.startsWith('My bakery app\n\n## What this app must do')).toBe(true)
    expect(hasProjectRulesTemplate(once)).toBe(true)
    expect(hasProjectRulesTemplate('My bakery app')).toBe(false)
  })
})
