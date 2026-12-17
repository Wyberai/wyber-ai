import { describe, it, expect } from 'vitest'
import { extractActions } from './extract'
import { buildActionManifest, serializeManifest, ACTION_SCHEMA } from './manifest'
import { FORM_LIMITS } from '../app-connect/handler'

const f = (content: string, path = 'src/App.tsx') => ({ [path]: { content } })

const CONTACT = `
export default function Contact() {
  const [sent, setSent] = useState(false)
  return (
    <section>
      <h2 className="text-3xl">Get in touch</h2>
      <form onSubmit={(e) => { e.preventDefault(); if (a > b) setSent(true) }} className="grid gap-3">
        <label htmlFor="n">Your name</label>
        <input id="n" name="name" required className="h-12" />
        <input type="email" name="email" placeholder="Email" required />
        <input type="tel" aria-label="Phone" />
        <textarea name="message" rows={4} />
        <button type="submit">Send message</button>
      </form>
    </section>
  )
}`

describe('the action list: what a visitor can do on a site', () => {
  it('reads a contact form: keys, labels, types and what is required', () => {
    const [a] = extractActions(f(CONTACT))
    expect(a.kind).toBe('enquiry')
    expect(a.title).toBe('Get in touch')
    expect(a.complete).toBe(true)
    expect(a.inputs.map(i => [i.key, i.type, i.required])).toEqual([['name', 'text', true], ['email', 'email', true], ['Phone', 'phone', false], ['message', 'multiline', false]])
    expect(a.inputs[0].label).toBe('Your name')
  })

  it('works out the key the way the form sender does: name, then aria-label, then label, then placeholder, then id, then type', () => {
    const src = `<form><input name="a" aria-label="b" placeholder="c" /><input aria-label="Second" placeholder="x" /><label>Third<input placeholder="y" /></label><input placeholder="Fourth" /><input id="fifth" /><input type="email" /></form>`
    const [a] = extractActions(f(src))
    expect(a.inputs.map(i => i.key)).toEqual(['a', 'Second', 'Third', 'Fourth', 'fifth', 'email'])
  })

  it('reads a booking form with a date, a time and a choice, and calls it a booking', () => {
    const src = `<h3>Book a service</h3><form><input name="name" /><input type="date" name="day" required /><input type="time" name="time" />
      <select name="service"><option value="">Choose one</option><option value="full">Full service</option><option>Puncture</option></select>
      <fieldset><label><input type="radio" name="pickup" value="Yes" /> Yes</label><label><input type="radio" name="pickup" value="No" /> No</label></fieldset>
      <button>Request booking</button></form>`
    const [a] = extractActions(f(src))
    expect(a.kind).toBe('booking')
    const by = Object.fromEntries(a.inputs.map(i => [i.key, i]))
    expect(by.day).toMatchObject({ type: 'date', required: true })
    expect(by.service.options).toEqual(['Full service', 'Puncture'])
    expect(by.pickup).toMatchObject({ type: 'select', options: ['Yes', 'No'] })
  })

  it('calls an email-only form a subscription', () => {
    const [a] = extractActions(f(`<h2>Newsletter</h2><form><input type="email" name="email" /><button>Subscribe</button></form>`))
    expect(a.kind).toBe('subscribe')
  })

  it('never lists sign-in, card or search forms', () => {
    const src = `
      <form><input name="email" /><input type="password" name="pw" /></form>
      <form><input name="cardholder" autoComplete="cc-name" /><input name="x" /></form>
      <form><input name="q" placeholder="Search" /></form>
      <form><input type="hidden" name="t" /><button>Go</button></form>`
    expect(extractActions(f(src))).toEqual([])
  })

  it('drops fields that would never be collected (secrets) even in a form that is listed', () => {
    const [a] = extractActions(f(`<form><input name="name" /><input type="email" name="email" /><input name="otp" /><input name="aadhaar" /></form>`))
    expect(a.inputs.map(i => i.key)).toEqual(['name', 'email'])
  })

  it('marks a form built by code as incomplete instead of guessing', () => {
    const src = `<form><input name="name" />{fields.map(x => <input key={x.id} name={x.name} />)}</form>`
    const [a] = extractActions(f(src))
    expect(a.complete).toBe(false)
    expect(a.inputs.map(i => i.key)).toContain('name')
    const b = extractActions(f(`<form><input name={field} /><input name="email" type="email" /></form>`))[0]
    expect(b.complete).toBe(false)
  })

  it('lists the same form once, gives different forms different ids, and skips tests and other file types', () => {
    const two = `<h2>Contact</h2><form><input name="email" type="email" /></form><h2>Contact</h2><form><input name="email" type="email" /><input name="note" /></form>`
    const list = extractActions({ ...f(two), 'src/Copy.tsx': { content: `<h2>Contact</h2><form><input name="email" type="email" /></form>` }, 'src/a.test.tsx': { content: CONTACT }, 'README.md': { content: CONTACT } })
    expect(list).toHaveLength(2)
    expect(new Set(list.map(a => a.id)).size).toBe(2)
  })

  it('survives odd or broken source without throwing', () => {
    for (const s of ['<form', '<form><input', '<form {...props}><input name="a" /></form>', '<form>{`${x}`}<textarea></form>', '', '<form></form>']) expect(() => extractActions(f(s))).not.toThrow()
    expect(extractActions({ a: null, b: undefined, c: 'x' } as never)).toEqual([])
  })
})

describe('the manifest', () => {
  const actions = extractActions(f(CONTACT))
  const base = { projectId: '11111111-2222-3333-4444-555555555555', name: 'Spoke and Chain', url: 'https://wyberai.com/app/spoke', actions, now: new Date('2026-12-12T10:00:00Z') }

  it('lists actions as available only when the owner has connected somewhere for entries to go', () => {
    const on = buildActionManifest({ ...base, connected: true })
    expect(on.schema).toBe(ACTION_SCHEMA)
    expect(on.delivery.state).toBe('owner-notified')
    expect(on.actions[0].available).toBe(true)
    const off = buildActionManifest({ ...base, connected: false })
    expect(off.delivery.state).toBe('not-connected')
    expect(off.actions[0]).toMatchObject({ available: false })
    expect(off.actions[0].unavailableReason).toBeTruthy()
  })

  it('takes its limits from the code that enforces them', () => {
    const m = buildActionManifest({ ...base, connected: true })
    expect(m.limits.perMinutePerVisitor).toBe(FORM_LIMITS.perMinutePerVisitor)
    expect(m.limits.perDayPerApp).toBe(FORM_LIMITS.perDayPerApp)
    expect(m.limits.valueLength).toBe(500)
  })

  it('says how to send, with the keys the form sender would have collected', () => {
    const m = buildActionManifest({ ...base, connected: true })
    expect(m.actions[0].send.url).toBe('https://wyberai.com/api/app-forms')
    expect(Object.keys(m.actions[0].send.body.fields)).toEqual(['name', 'email', 'Phone', 'message'])
    expect(m.actions[0].send.body.projectId).toBe(base.projectId)
  })

  it('is plain JSON of a sensible size, and tells an assistant not to send secrets', () => {
    const text = serializeManifest(buildActionManifest({ ...base, connected: true }))
    expect(JSON.parse(text).rules.join(' ')).toMatch(/passwords/i)
    expect(text.length).toBeLessThan(6000)
    expect(text.endsWith('\n')).toBe(true)
  })

  it('with no forms it is still valid and lists nothing', () => {
    const m = buildActionManifest({ ...base, actions: [], connected: true })
    expect(m.actions).toEqual([])
  })
})

describe('real component shapes', () => {
  it('tells an email or a phone box apart even when it is typed as plain text', () => {
    const [a] = extractActions(f(`<form><input aria-label="Your name" /><input aria-label="Email" /><input placeholder="Phone" /></form>`))
    expect(a.inputs.map(i => i.type)).toEqual(['text', 'email', 'phone'])
    expect(a.kind).toBe('enquiry')
  })
  it('takes the title from the component around the form when the form has none', () => {
    const [a] = extractActions(f(`<HeroLead formTitle="Get a price"><form><input aria-label="Your name" /><input aria-label="Phone" /><button>Call me back</button></form></HeroLead>`))
    expect(a.title).toBe('Get a price')
  })
  it('calls a sign-up with only an email a subscription', () => {
    const [a] = extractActions(f(`<FooterSignup signupTitle="Service reminders"><form><input aria-label="Email" placeholder="Your email" /><button>Sign up</button></form></FooterSignup>`))
    expect(a.kind).toBe('subscribe')
    expect(a.title).toBe('Service reminders')
  })
})

import { readFileSync } from 'node:fs'
import { storeActionList, readActionList, actionsPath } from './store'

describe('publishing', () => {
  const memory = () => {
    const files = new Map<string, string>()
    const admin = { storage: { from: () => ({
      upload: async (p: string, body: string) => { files.set(p, body); return { error: null } },
      download: async (p: string) => ({ data: files.has(p) ? new Blob([files.get(p)!]) : null }),
    }) } }
    return { files, admin }
  }

  it('stores the list next to the page and reads the same thing back', async () => {
    const { admin, files } = memory()
    const out = await storeActionList(admin, { projectId: 'p1', name: 'Spoke', url: 'https://wyberai.com/app/spoke', html: '<meta name="description" content="Bicycle repairs in Pune">', files: f(CONTACT), connected: true })
    expect(out).toEqual({ stored: true, actions: 1 })
    expect([...files.keys()]).toEqual([actionsPath('p1')])
    const m = JSON.parse((await readActionList(admin, 'p1'))!)
    expect(m.site).toMatchObject({ name: 'Spoke', description: 'Bicycle repairs in Pune' })
    expect(m.actions[0].available).toBe(true)
  })

  it('never stops a publish: a storage failure or broken source is reported, not thrown', async () => {
    const bad = { storage: { from: () => ({ upload: async () => ({ error: new Error('down') }), download: async () => ({ data: null }) }) } }
    await expect(storeActionList(bad, { projectId: 'p', name: 'x', url: 'u', files: f(CONTACT), connected: true })).resolves.toMatchObject({ stored: false })
    const throwing = { storage: { from: () => { throw new Error('boom') } } }
    await expect(storeActionList(throwing as never, { projectId: 'p', name: 'x', url: 'u', files: f(CONTACT), connected: true })).resolves.toEqual({ stored: false, actions: 0 })
  })

  it('is written on publish, only marked connected when the form sender is on the page, and removed on unpublish', () => {
    const route = readFileSync('src/app/api/publish/route.ts', 'utf8')
    expect(route).toContain('storeActionList(admin')
    expect(route).toContain('connected: formsConnected')
    expect(route).toMatch(/actionsPath\(projectId\),\s*\n\s*factsPath\(projectId\),\s*\n\s*conciergePath\(projectId\),\s*\n\s*`\$\{projectId\}\/icon-192\.png`/)
  })
})
