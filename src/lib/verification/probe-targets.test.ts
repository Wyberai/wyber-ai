import { describe, expect, it } from 'vitest'
import { WYBER_BRIDGE_SNIPPET, WYBER_PROBE_TARGETS_SRC } from '@/lib/wyber-preview/bridge'

type Fake = { text?: string; attrs?: Record<string, string>; form?: object | null; type?: string; hidden?: boolean }
const node = (f: Fake) => ({
  innerText: f.text ?? '',
  getAttribute: (k: string) => f.attrs?.[k] ?? null,
  form: f.form ?? null,
  type: f.type,
  offsetParent: f.hidden ? null : {},
})

function targets(list: Fake[]): { run: string[]; skipped: number } {
  const fn = new Function('document', `${WYBER_PROBE_TARGETS_SRC};return probeTargets()`)
  const r = fn({ querySelectorAll: () => list.map(node) }) as { run: { label: string }[]; skipped: number }
  return { run: r.run.map(t => t.label), skipped: r.skipped }
}

describe('what the preview check may press', () => {
  it('never presses buttons that pay, send, delete or sign out', () => {
    const risky = ['Pay ₹499', 'Send message', 'Submit', 'Buy now', 'Checkout', 'Place order', 'Subscribe', 'Delete', 'Log out', 'Logout', 'Cancel']
    expect(targets(risky.map(text => ({ text })))).toEqual({ run: [], skipped: risky.length })
  })

  it('reads the hidden label and tooltip too', () => {
    expect(targets([{ text: 'Go', attrs: { 'aria-label': 'Send invoice' } }, { text: '✕', attrs: { title: 'Delete row' } }]).run).toEqual([])
  })

  it('never submits a form, but presses a plain button inside one', () => {
    expect(targets([
      { text: 'Continue', form: {}, type: 'submit' },
      { text: 'Next step', form: {}, type: 'button' },
      { text: 'Overview', type: 'submit' },
    ]).run).toEqual(['Next step', 'Overview'])
  })

  it('does not follow mail, phone or outside links', () => {
    const hrefs = ['mailto:a@b.test', 'tel:123', 'https://example.test', '//example.test']
    expect(targets(hrefs.map((href, i) => ({ text: `Contact ${i}`, attrs: { href } }))).run).toEqual([])
  })

  it('still visits ordinary sections, including ones that only look close to a risky word', () => {
    const ok = ['Dashboard', 'Payments', 'Orders', 'Settings', 'Sender list']
    expect(targets(ok.map(text => ({ text, attrs: { href: '#/x' } }))).run).toEqual(ok)
  })

  it('is the code the preview actually runs', () => {
    expect(WYBER_BRIDGE_SNIPPET).toContain(WYBER_PROBE_TARGETS_SRC)
    expect(WYBER_BRIDGE_SNIPPET).toContain('found=probeTargets()')
    expect(() => new Function(WYBER_BRIDGE_SNIPPET)).not.toThrow()
  })
})
