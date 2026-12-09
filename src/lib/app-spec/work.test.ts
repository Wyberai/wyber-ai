import { describe, it, expect } from 'vitest'
import { workFor } from './work'
import { appNavFor, planApp } from './plan'
import { renderApp } from './render'
import { DEMO_APPS } from './demo-models'
import { HOME_TSX } from './runtime-home'
import type { AppEntity } from './types'

const entity = (id: string, extra: Partial<AppEntity> = {}): AppEntity => ({ id, label: id, singular: id, title: 'name', blurb: '', fields: [{ id: 'name', label: 'Name', type: 'text' }], sample: [], ...extra })
const staged = entity('jobs', { status: 's', fields: [{ id: 'name', label: 'Name', type: 'text' }, { id: 's', label: 'Stage', type: 'select', options: ['In', 'Doing', 'Out'] }] })
const dated = entity('visits', { fields: [{ id: 'name', label: 'Name', type: 'text' }, { id: 'when', label: 'When', type: 'date' }] })
const owed = entity('bills', { amount: 'due' })

describe('the working screen follows the job', () => {
  it.each([
    ['pipeline', [entity('people'), staged], 'board', 'jobs'],
    ['booking', [entity('people'), dated], 'agenda', 'visits'],
    ['billing', [dated, owed], 'ledger', 'bills'],
    ['tracker', [entity('people'), dated], 'log', 'visits'],
    ['register', [staged, dated, owed], 'directory', 'jobs'],
  ] as const)('%s', (intent, entities, work, focus) => expect(workFor(intent, [...entities])).toEqual({ work, focus }))

  it('falls back to a directory when the data cannot carry the screen', () => {
    const twoStages = entity('x', { status: 's', fields: [{ id: 's', label: 'S', type: 'select', options: ['a', 'b'] }] })
    for (const intent of ['pipeline', 'booking', 'billing', 'tracker'] as const) {
      expect(workFor(intent, [twoStages, entity('y')])).toEqual({ work: 'directory', focus: 'x' })
    }
  })

  it('writes the choice into the app, naming a list it really has', () => {
    for (const demo of DEMO_APPS) {
      const spec = planApp(demo.prompt, { seed: demo.seed })
      const { files } = renderApp(spec, demo.model)
      const layout = JSON.parse(files['src/schema.ts'].slice(files['src/schema.ts'].indexOf('} = {') + 4)).layout
      expect(['board', 'agenda', 'ledger', 'log', 'directory']).toContain(layout.work)
      expect(demo.model.entities.map(e => e.id)).toContain(layout.focus)
    }
  })

  it('dates a log entry by when it happened, not by when it is due', () => {
    expect(HOME_TSX).toContain("e.fields.find(f => f.type === 'date' && f.id !== e.due)")
    expect(HOME_TSX).toContain('const d = entryDateOf(entity)')
  })
  it('keeps the hidden labels inside the sideways-scrolling board, so a phone page never scrolls sideways', () => {
    expect(HOME_TSX).toContain('className="relative flex items-start gap-3 overflow-x-auto')
  })
  it('has a screen for every choice, and every one can add and open a record', () => {
    for (const name of ['Board', 'Agenda', 'Ledger', 'Log', 'Directory']) expect(HOME_TSX).toContain(`function ${name}(`)
    expect(HOME_TSX).toContain('const SCREENS = { board: Board, agenda: Agenda, ledger: Ledger, log: Log, directory: Directory, round: Round }')
    expect(HOME_TSX).toContain('<FormDialog entity={entity}')
  })
})

describe('where the menu sits', () => {
  const share = (intent: 'pipeline' | 'billing') => Array.from({ length: 400 }, (_, i) => appNavFor(intent, `seed-${i}`)).filter(n => n === 'top').length / 400
  it('differs between apps of the same kind, leaning by job', () => {
    expect(share('pipeline')).toBeGreaterThan(0.55)
    expect(share('pipeline')).toBeLessThan(0.85)
    expect(share('billing')).toBeGreaterThan(0.2)
    expect(share('billing')).toBeLessThan(0.5)
  })
  it('stays the same for the same app, and older specs keep the side menu', () => {
    expect(appNavFor('booking', 'a')).toBe(appNavFor('booking', 'a'))
    const demo = DEMO_APPS[0]
    const spec = planApp(demo.prompt, { seed: demo.seed })
    delete spec.layout.nav
    expect(renderApp(spec, demo.model).files['src/App.tsx']).toContain('<SidebarNav')
  })
  it('always keeps the phone menu at the bottom', () => {
    const demo = DEMO_APPS[0]
    for (const nav of ['side', 'top'] as const) {
      const spec = planApp(demo.prompt, { seed: demo.seed })
      spec.layout.nav = nav
      const app = renderApp(spec, demo.model).files['src/App.tsx']
      expect(app).toContain('<BottomTabBar')
      expect(app).toContain(nav === 'top' ? '<Tabs ' : '<SidebarNav')
    }
  })
})
