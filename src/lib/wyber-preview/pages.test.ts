// The page / screen picker's script (pages.ts), run on a stand-in page.
import { describe, expect, it } from 'vitest'
import { WYBER_PAGES_SRC } from './pages'

type Entry = { text: string; attrs?: Record<string, string>; hidden?: boolean }
function load(entries: Entry[]) {
  const clicked: string[] = []
  const sent: { pages: { label: string; current: boolean }[] }[] = []
  let onMessage: (e: { data: unknown }) => void = () => {}
  const nodes = entries.map(en => ({
    innerText: en.text, disabled: false,
    getAttribute: (k: string) => en.attrs?.[k] ?? null,
    getClientRects: () => (en.hidden ? [] : [{}]),
    click: () => clicked.push(en.text),
  }))
  const window = { parent: { postMessage: (m: (typeof sent)[number]) => sent.push(m) }, addEventListener: (_: string, f: typeof onMessage) => { onMessage = f } }
  new Function('window', 'document', WYBER_PAGES_SRC)(window, { querySelectorAll: () => nodes })
  return { clicked, send: (data: unknown) => onMessage({ data }), list: () => { onMessage({ data: { type: 'wyber-list-pages' } }); return sent.at(-1)!.pages } }
}

describe('page picker script', () => {
  const app = load([
    { text: 'Overview', attrs: { 'aria-current': 'page' } },
    { text: 'Follow-ups\n5' },
    { text: 'Search\nCtrl K' },
    { text: '+ Add order' }, { text: 'New booking' }, { text: 'Log out' }, { text: 'Delete all' },
    { text: 'Instagram', attrs: { href: 'https://instagram.com/x' } },
    { text: 'Prices', attrs: { href: '#prices' } },
    { text: 'Hidden page', hidden: true },
    { text: 'Overview' },
  ])

  it('lists places to go, once each, and leaves out actions and links that leave the app', () => {
    expect(app.list()).toEqual([{ label: 'Overview', current: true }, { label: 'Follow-ups', current: false }, { label: 'Prices', current: false }])
  })

  it('clicks only the chosen entry, and ignores a name it does not offer', () => {
    app.send({ type: 'wyber-goto', label: 'Follow-ups' })
    app.send({ type: 'wyber-goto', label: 'Delete all' })
    expect(app.clicked).toEqual(['Follow-ups\n5'])
  })

  it('does nothing outside a frame', () => {
    const window: { parent?: unknown; addEventListener: () => never } = { addEventListener: () => { throw new Error('should not listen') } }
    window.parent = window
    expect(() => new Function('window', 'document', WYBER_PAGES_SRC)(window, {})).not.toThrow()
  })
})
