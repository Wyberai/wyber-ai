import { describe, it, expect } from 'vitest'
import { WYBER_HEALTH_SRC, WYBER_BRIDGE_SNIPPET } from './bridge'
import { checkHealth, type HealthInput } from '../page-health'

// A tiny fake page: elements with computed styles, so the real in-page script runs on it in plain Node.
type Style = Record<string, string>
interface Fake { contains(n: Fake | null): boolean; nodeType: 1; tagName: string; parentElement: Fake | null; attrs: Record<string, string>; style: Style; rect: { width: number; height: number }; innerText: string; getAttribute(n: string): string | null; hasAttribute(n: string): boolean; getBoundingClientRect(): { width: number; height: number }; querySelector(s: string): Fake | null }
const el = (tag: string, style: Style = {}, o: { parent?: Fake | null; attrs?: Record<string, string>; text?: string; w?: number; h?: number; child?: Fake | null } = {}): Fake => ({
  nodeType: 1, tagName: tag.toUpperCase(), parentElement: o.parent ?? null, attrs: o.attrs ?? {}, style: { color: 'rgb(0, 0, 0)', backgroundColor: 'rgba(0, 0, 0, 0)', backgroundImage: 'none', fontSize: '16px', fontWeight: '400', display: 'block', ...style },
  rect: { width: o.w ?? 200, height: o.h ?? 24 }, innerText: o.text ?? '',
  getAttribute(n) { return n in this.attrs ? this.attrs[n] : null }, hasAttribute(n) { return n in this.attrs },
  getBoundingClientRect() { return this.rect }, querySelector() { return o.child ?? null },
  contains(n: Fake | null) { for (let c = n; c; c = c.parentElement) if (c === this) return true; return false },
})
const run = (target: Fake, stack?: Fake[]) => (new Function('getComputedStyle', 'document', `${WYBER_HEALTH_SRC}; return wyberHealth`)((e: Fake) => e.style, { elementsFromPoint: stack ? () => stack : undefined }) as (e: Fake) => Record<string, unknown>)(target)

describe('the preview reports real colours for the health checks', () => {
  it('finds the colour really behind the text, walking up past transparent boxes', () => {
    const body = el('body', { backgroundColor: 'rgb(10, 20, 30)' })
    const section = el('section', {}, { parent: body })
    const p = el('p', { color: 'rgb(250, 250, 250)' }, { parent: section, text: 'Hi' })
    expect(run(p)).toMatchObject({ fg: 'rgb(250, 250, 250)', bg: 'rgb(10, 20, 30)', bgImage: false })
  })
  it('combines a semi-transparent layer with what is under it', () => {
    const body = el('body', { backgroundColor: 'rgb(255, 255, 255)' })
    const card = el('div', { backgroundColor: 'rgba(0, 0, 0, 0.5)' }, { parent: body })
    const p = el('p', {}, { parent: card, text: 'Hi' })
    expect(run(p).bg).toBe('rgb(128, 128, 128)')
  })
  it('assumes the browser default white when nothing sets a background', () => {
    expect(run(el('p', {}, { text: 'Hi' })).bg).toBe('rgb(255, 255, 255)')
  })
  it('says "a picture is behind it" instead of guessing a colour', () => {
    const hero = el('section', { backgroundImage: 'url(hero.jpg)' })
    const h1 = el('h1', { color: 'rgb(255, 255, 255)' }, { parent: hero, text: 'Hi' })
    expect(run(h1)).toMatchObject({ bg: null, bgImage: true })
    const gradient = el('div', { backgroundImage: 'linear-gradient(red, blue)' })
    expect(run(el('p', {}, { parent: gradient, text: 'x' }))).toMatchObject({ bg: null, bgImage: true })
  })
  it('a picture on a layer UNDER the text (a sibling, not an ancestor) also means there is no single backdrop colour', () => {
    const body = el('body', { backgroundColor: 'rgb(255, 255, 255)' })
    const wrap = el('section', {}, { parent: body })
    const image = el('img', {}, { parent: wrap })
    const h1 = el('h1', { color: 'rgb(255, 255, 255)' }, { parent: wrap, text: 'Hi' })
    expect(run(h1, [h1, image, wrap, body])).toMatchObject({ bg: null, bgImage: true })
    // The same page with a solid layer under it is judged normally, and an overlay ABOVE the text does not count.
    const overlayAbove = el('div', { backgroundImage: 'url(x.png)' }, { parent: wrap })
    expect(run(h1, [overlayAbove, h1, wrap, body])).toMatchObject({ bg: 'rgb(255, 255, 255)', bgImage: false })
    const gradientUnder = el('div', { backgroundImage: 'linear-gradient(red, blue)' }, { parent: wrap })
    expect(run(h1, [h1, gradientUnder, wrap, body])).toMatchObject({ bgImage: true })
  })
  it('does not guess when a colour is in a format it cannot read', () => {
    const odd = el('div', { backgroundColor: 'color(display-p3 0.1 0.2 0.3)' })
    expect(run(el('p', {}, { parent: odd, text: 'x' }))).toMatchObject({ bg: null, bgImage: false })
  })
  it('reads modern space-separated colours with a slash alpha', () => {
    const body = el('body', { backgroundColor: 'rgb(0 0 0 / 0.5)' })
    expect(run(el('p', {}, { parent: body, text: 'x' })).bg).toBe('rgb(128, 128, 128)')
  })
  it('reports size, weight, role, name and alt', () => {
    const b = el('button', { fontWeight: '700', fontSize: '19px' }, { text: '  Order now ', w: 120, h: 40, attrs: {} })
    expect(run(b)).toMatchObject({ tag: 'button', bold: true, fontSize: 19, interactive: true, name: 'Order now', w: 120, h: 40 })
    expect(run(el('a', {}, { attrs: { href: '#', 'aria-label': 'Menu' }, text: '' }))).toMatchObject({ interactive: true, name: 'Menu' })
    expect(run(el('a', {}, { text: 'x' })).interactive).toBe(false) // an anchor with no href is not a control
    expect(run(el('img', {}, { attrs: { alt: '' } }))).toMatchObject({ isImg: true, hasAlt: true })
    expect(run(el('img', {}))).toMatchObject({ isImg: true, hasAlt: false })
    expect(run(el('input', {}, { attrs: { type: 'email', name: 'contact' } }))).toMatchObject({ inputType: 'email', inputName: 'contact', interactive: true })
    expect(run(el('span', { display: 'inline' }, { text: 'x' })).inline).toBe(true)
  })
  it('feeds the health checks end to end: pale text on a white page is flagged, readable text is not', () => {
    const pale = run(el('p', { color: 'rgb(200, 200, 200)' }, { text: 'Hello' }))
    expect(checkHealth({ ...(pale as unknown as HealthInput), text: 'Hello' }).map(f => f.code)).toContain('contrast-low')
    const fine = run(el('p', { color: 'rgb(20, 20, 20)' }, { text: 'Hello' }))
    expect(checkHealth({ ...(fine as unknown as HealthInput), text: 'Hello' }).map(f => f.code)).not.toContain('contrast-low')
  })
  it('the selection message carries it, and the snippet still parses', () => {
    expect(WYBER_BRIDGE_SNIPPET).toContain('health:wyberHealth(el)')
    expect(() => new Function(WYBER_BRIDGE_SNIPPET.replace(/^\/\*[^*]*\*\//, ''))).not.toThrow()
  })
})
