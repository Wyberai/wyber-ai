import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { setupSteps, setupWarning } from './setup-guide'

const APP = 'https://wyberai.com/app/pune-tiffin'
const state = (steps: ReturnType<typeof setupSteps>, id: string) => steps.find(s => s.id === id)!.state

describe('what is left before real people can sign up', () => {
  it('a brand-new Supabase project has two things to do, each with the page that does it', () => {
    const steps = setupSteps('abc', { site_url: 'http://localhost:3000' }, APP)
    expect(state(steps, 'links')).toBe('todo')
    expect(state(steps, 'emails')).toBe('todo')
    expect(steps[0].copy).toBe(APP)
    expect(steps[1].links!.map(l => l.href)).toEqual(['https://supabase.com/dashboard/project/abc/auth/smtp', 'https://supabase.com/dashboard/project/abc/auth/providers'])
    expect(setupWarning(steps, APP)).toContain('customers will not get the sign-up email')
  })
  it('says done when it is, and then warns about nothing', () => {
    for (const email of [{ smtp_host: 'smtp.example.com' }, { mailer_autoconfirm: true }]) {
      const steps = setupSteps('abc', { site_url: APP, ...email }, APP)
      expect([state(steps, 'links'), state(steps, 'emails')]).toEqual(['done', 'done'])
      expect(setupWarning(steps, APP)).toBeUndefined()
    }
  })
  it('asks the owner to check when the settings cannot be read, and never claims they are fine', () => {
    const steps = setupSteps('abc', null, null)
    expect([state(steps, 'links'), state(steps, 'emails')]).toEqual(['check', 'check'])
  })
  it('never passes the settings themselves to the browser', () => {
    const server = readFileSync('src/lib/setup-guide.server.ts', 'utf8')
    expect(server).toContain("smtp_host: all.smtp_host ? 'set' : null")
    expect(server).not.toMatch(/smtp_pass|secret:/)
    expect(readFileSync('src/app/api/connectors/supabase/setup/route.ts', 'utf8')).toContain('project.user_id !== user.id')
  })
  it('is shown where sign-in is set up, and checked at publish', () => {
    expect(readFileSync('src/components/editor/SupabaseConnector.tsx', 'utf8')).toContain('<SetupGuide')
    expect(readFileSync('src/app/api/publish/route.ts', 'utf8')).toContain('setupWarning(')
  })
})

describe('the box after publishing links to the right place', () => {
  it('sends a sign-in warning to Login & data, and shows no payment link for other notes', () => {
    const bar = readFileSync('src/components/editor/TopBar.tsx', 'utf8')
    expect(bar).toContain("'Open Login & data'")
    expect(bar).toContain('{n.fixIn && <button')
  })
})

describe('the charge for a second live site is asked in the page', () => {
  it('never depends on a browser pop-up, which some browsers do not show', () => {
    const bar = readFileSync('src/components/editor/TopBar.tsx', 'utf8')
    expect(bar).not.toContain('Put this site live for')
    expect(bar).toContain('setChargeAsk({ message: data.message, credits: data.credits })')
    expect(bar).toContain('Put it live for')
  })
})
