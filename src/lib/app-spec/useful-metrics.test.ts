// "Orders of one jar" and "Bills in the book" were tiles that told the owner nothing.
import { describe, it, expect } from 'vitest'
import { usefulMetrics } from './model'
import type { AppModel } from './types'

const model = (metrics: AppModel['metrics']) => ({ appName: 'x', tagline: 'x', homeIntro: 'x', metrics, entities: [{ id: 'orders', label: 'Orders', singular: 'Order', title: 'n', blurb: '', sample: [], fields: [{ id: 'n', label: 'Name', type: 'text' }, { id: 'jars', label: 'Jars', type: 'number' }, { id: 'state', label: 'State', type: 'select', options: ['New', 'Done'] }] }] }) as AppModel
const m = (id: string, where?: { field: string; op: 'eq' | 'neq'; value: string }) => ({ id, label: id, kind: where ? 'countWhere' as const : 'count' as const, entity: 'orders', where })

describe('home screen tiles', () => {
  it('drops splits by quantity and totals that only fill space', () => {
    const out = usefulMetrics(model([m('all'), m('open', { field: 'state', op: 'neq', value: 'Done' }), m('done', { field: 'state', op: 'eq', value: 'Done' }), m('new', { field: 'state', op: 'eq', value: 'New' }), m('one', { field: 'jars', op: 'eq', value: '1' }), m('more', { field: 'jars', op: 'neq', value: '1' })]))
    expect(out.map(x => x.id)).toEqual(['open', 'done', 'new'])
  })
  it('keeps enough to fill a row, and never more than four', () => {
    expect(usefulMetrics(model([m('all'), m('open', { field: 'state', op: 'neq', value: 'Done' }), m('one', { field: 'jars', op: 'eq', value: '1' })])).map(x => x.id)).toEqual(['open', 'all'])
    expect(usefulMetrics(model(Array.from({ length: 6 }, (_, i) => m(`s${i}`, { field: 'state', op: 'eq', value: 'New' })))).length).toBe(4)
  })
})
