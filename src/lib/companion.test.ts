import { describe, it, expect } from 'vitest'
import { appBrief, companionPrompt, mentionedProject, records, screens, MAX_BRIEF, type SourceProject } from './companion'
import { DEMO_APPS } from './app-spec/demo-models'
import { planApp, renderApp } from './app-spec'
import { parseCheckout, configFileContent } from './app-functions/config'

const demo = (i: number): SourceProject => {
  const d = DEMO_APPS[i]
  return { name: d.model.appName, project_type: 'app', initial_prompt: d.prompt, files: renderApp(planApp(d.prompt, { seed: d.seed }), d.model).files as never }
}

describe('the app brief, from apps the builder itself made', () => {
  it('says what was asked, and finds the records and screens', () => {
    for (let i = 0; i < DEMO_APPS.length; i++) {
      const p = demo(i)
      const brief = appBrief(p)
      expect(brief, p.name!).toContain(p.name!)
      expect(brief, p.name!).toContain(DEMO_APPS[i].prompt.slice(0, 40))
      expect(screens(p.files!).length, p.name!).toBeGreaterThan(1)
      // The shop's own records, never the framework's internal types.
      for (const e of DEMO_APPS[i].model.entities) expect(brief, `${p.name}: ${e.label}`).toContain(`- ${e.label}: `)
      expect(brief, p.name!).not.toMatch(/- (Field|Computed|Entity|Api|Parsed):/)
      expect(brief.length).toBeLessThanOrEqual(MAX_BRIEF + 2)
    }
  })
  it('prints the first one for a human to read', () => { console.log(appBrief(demo(0))) })
})

describe('the app brief', () => {
  const checkout = parseCheckout({ provider: 'razorpay', currency: 'INR', items: { r: { name: 'Rice 5kg', amount: 49900 } } })
  const p: SourceProject = {
    name: 'Rane Traders', project_type: 'website', initial_prompt: 'A rice shop site', knowledge: 'Always say prices in rupees. API_KEY=Xk29dLmQ81ZpTr55',
    files: {
      'supabase/schema.sql': 'create table orders (id uuid primary key, customer text, bags int);',
      'src/index.css': ':root { --primary: #0f766e; --background: #fff }',
      'app-functions.json': { content: checkout.ok ? configFileContent(checkout.checkout) : '' },
    },
  }
  it('carries the tables, colours, prices and notes', () => {
    const b = appBrief(p)
    for (const t of ['orders: id, customer, bags', 'primary: #0f766e', 'Rice 5kg: 499.00 INR', 'Always say prices in rupees']) expect(b).toContain(t)
  })
  it('never carries a key', () => { expect(appBrief(p)).not.toContain('Xk29dLmQ81ZpTr55') })
  it('reads shapes from the code when there is no database', () => {
    expect(records({ 'src/types.ts': 'export interface Bill { id: string; customer: string; total: number }\ninterface CardProps { a: string; b: string }' })).toEqual(['Bill: id, customer, total'])
  })
  it('leaves out sections it has nothing for, rather than inventing', () => {
    const b = appBrief({ name: 'Empty', project_type: 'app', files: {} })
    expect(b).not.toContain('## ')
  })
  it('the first request mentions the shared database only when there is one', () => {
    expect(companionPrompt('Rane', 'mobile', true)).toContain('same database')
    expect(companionPrompt('Rane', 'mobile', false)).not.toContain('same database')
  })
})

describe('noticing that a request is about an existing project', () => {
  const projects = [{ id: '1', name: 'Rane Traders' }, { id: '2', name: 'Clinic Desk' }, { id: '3', name: 'Shop' }]
  it('finds the one named', () => {
    expect(mentionedProject('I want a mobile app for Rane Traders', projects)?.id).toBe('1')
    expect(mentionedProject('make the same app as clinic desk but for phones', projects)?.id).toBe('2')
  })
  it('stays quiet when unsure', () => {
    expect(mentionedProject('build me a shop app', projects)).toBeNull()
    expect(mentionedProject('an app for Rane Traders and Clinic Desk', projects)).toBeNull()
    expect(mentionedProject('Rane Traders', projects)).toBeNull()
    expect(mentionedProject('a tracker for my gym members', projects)).toBeNull()
  })
})
