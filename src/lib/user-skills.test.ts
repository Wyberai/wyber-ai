import { describe, it, expect, beforeAll } from 'vitest'
import { readFileSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'
import { loadSkillsFor, matchSkills, parseSkillFile, skillsPrompt, MAX_SKILLS_PER_BUILD, MAX_SKILL_TEXT, type Skill } from './user-skills'

const skill = (over: Partial<Skill>): Skill => ({ name: 'GST billing', description: 'How bills and invoices should work', triggers: 'bill, invoice, GST', instructions: '- Amounts in rupees', enabled: true, ...over })

describe('which skills a request calls for', () => {
  it('uses one whose trigger word appears, singular or plural', () => {
    expect(matchSkills([skill({})], 'add invoices to my shop')).toHaveLength(1)
    expect(matchSkills([skill({})], 'make a GST report')).toHaveLength(1)
  })
  it('leaves it out otherwise, and does not match inside another word', () => {
    expect(matchSkills([skill({})], 'a gym membership app')).toHaveLength(0)
    expect(matchSkills([skill({})], 'a billion dollar landing page')).toHaveLength(0)
  })
  it('uses one named outright', () => {
    expect(matchSkills([skill({ triggers: '' , name: 'Clinic style'})], 'use my clinic style for this')).toHaveLength(1)
  })
  it('with no trigger words, needs two telling words from the description', () => {
    const s = skill({ name: 'Booking', triggers: '', description: 'Appointment slots and reminders for patients' })
    expect(matchSkills([s], 'appointment screen with reminders')).toHaveLength(1)
    expect(matchSkills([s], 'send reminders')).toHaveLength(0)
  })
  it('skips a skill that is switched off, and takes at most three, best first', () => {
    expect(matchSkills([skill({ enabled: false })], 'invoice')).toHaveLength(0)
    const many = Array.from({ length: 6 }, (_, i) => skill({ name: `s${i}`, triggers: i === 5 ? 'invoice, rupees' : 'invoice' }))
    const got = matchSkills(many, 'invoice in rupees')
    expect(got).toHaveLength(MAX_SKILLS_PER_BUILD)
    expect(got[0].name).toBe('s5')
  })
})

describe('what is sent to the builder', () => {
  it('is nothing when nothing applies, so the build is unchanged', () => { expect(skillsPrompt([])).toBe('') })
  it('says skills never override safety, and carries no key', () => {
    const p = skillsPrompt([skill({ instructions: 'Use API_KEY=Xk29dLmQ81ZpTr55 for it' })])
    expect(p).toContain('below safety and security rules')
    expect(p).not.toContain('Xk29dLmQ81ZpTr55')
  })
  it('stays within its size', () => {
    expect(skillsPrompt([skill({ name: 'a', instructions: 'x'.repeat(5000) }), skill({ name: 'b', instructions: 'y'.repeat(5000) })]).length).toBeLessThan(MAX_SKILL_TEXT + 700)
  })
  it('is empty when the table is missing', async () => {
    const db = { from: () => ({ select: () => ({ eq: () => ({ eq: () => ({ limit: async () => ({ data: null, error: { message: 'no table' } }) }) }) }) }) }
    expect(await loadSkillsFor(db, 'u', 'invoice')).toBe('')
  })
})

describe('pasting a SKILL.md', () => {
  it('reads the header and the instructions', () => {
    const s = parseSkillFile('---\r\nname: GST billing\r\ndescription: "How bills work"\r\ntriggers: bill, invoice\r\n---\r\n- Rupees only\r\n- Show tax')
    expect(s).toEqual({ name: 'GST billing', description: 'How bills work', triggers: 'bill, invoice', instructions: '- Rupees only\n- Show tax' })
  })
  it('takes plain text too, naming it from its heading', () => {
    expect(parseSkillFile('# House style\nUse large buttons.').name).toBe('House style')
  })
})

describe('the table, on real Postgres', () => {
  const A = '00000000-0000-4000-8000-000000000001', B = '00000000-0000-4000-8000-000000000002'
  let db: PGlite
  const as = async (who: string | null, q: string) => {
    await db.exec(`reset role; select set_config('request.uid', '${who ?? ''}', false); set role ${who ? 'authenticated' : 'anon'};`)
    try { return (await db.query(q)).rows } finally { await db.exec('reset role') }
  }
  beforeAll(async () => {
    db = new PGlite()
    await db.exec(`create role anon nologin; create role authenticated nologin; create role service_role nologin;
      create schema auth; create table auth.users (id uuid primary key);
      create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.uid', true), '')::uuid $$;
      grant usage on schema auth, public to anon, authenticated; grant execute on function auth.uid() to anon, authenticated;
      insert into auth.users values ('${A}'), ('${B}');`)
    const sql = readFileSync('supabase/migrations/20261207180000_user_skills.sql', 'utf8')
    await db.exec(sql); await db.exec(sql)
  }, 60_000)
  it('each person sees and changes only their own', async () => {
    await as(A, `insert into user_skills (name, instructions) values ('Mine', 'x')`)
    expect(await as(A, 'select name from user_skills')).toEqual([{ name: 'Mine' }])
    expect(await as(B, 'select * from user_skills')).toEqual([])
    expect(await as(B, `delete from user_skills returning *`)).toEqual([])
    await expect(as(B, `insert into user_skills (user_id, name, instructions) values ('${A}', 'Planted', 'x')`)).rejects.toThrow()
    await expect(as(null, 'select * from user_skills')).rejects.toThrow()
  })
  it('stops at thirty', async () => {
    for (let i = 0; i < 30; i++) await as(B, `insert into user_skills (name, instructions) values ('k${i}', 'x')`)
    await expect(as(B, `insert into user_skills (name, instructions) values ('one more', 'x')`)).rejects.toThrow(/30 skills/)
  })
})
