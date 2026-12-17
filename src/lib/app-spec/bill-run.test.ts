// A tiffin business asked for monthly bills and got a form to type them in. The bills are now worked out.
import { describe, it, expect } from 'vitest'
import { build } from 'esbuild'
import { renderApp, planApp, normalizeModel, validateModel } from './index'
import { billRunReminder } from './model'

const RAW = {
  appName: 'Tiffin Register', tagline: 'Customers, daily tiffins and monthly bills', homeIntro: 'Keep customers, mark tiffins each day and make the bills every month.',
  entities: [
    { id: 'customers', label: 'Customers', singular: 'Customer', title: 'name', blurb: 'Who takes tiffin.', contact: 'phone', fields: [{ id: 'name', label: 'Name', type: 'text', required: true }, { id: 'phone', label: 'Phone', type: 'phone' }, { id: 'price', label: 'Price per tiffin', type: 'money' }], sample: [{ name: 'Meera', price: 80 }, { name: 'Ravi', price: 70 }, { name: 'Asha' }] },
    { id: 'meals', label: 'Meals', singular: 'Meal', title: 'note', blurb: 'Tiffins sent.', fields: [{ id: 'note', label: 'Meal', type: 'text', required: true }, { id: 'customer', label: 'Customer', type: 'ref', ref: 'customers' }, { id: 'date', label: 'Date', type: 'date' }, { id: 'count', label: 'Tiffins', type: 'number' }], sample: [{ note: 'Lunch', customer: 'Meera', date: 'today', count: 1 }, { note: 'Dinner', customer: 'Ravi', date: 'today', count: 2 }, { note: 'Lunch 2', customer: 'Asha', date: 'today', count: 1 }] },
    { id: 'bills', label: 'Bills', singular: 'Bill', title: 'title', blurb: 'What is owed.', status: 'state', finalStatuses: ['Paid'], due: 'due', amount: 'total', fields: [{ id: 'title', label: 'Bill', type: 'text', required: true }, { id: 'customer', label: 'Customer', type: 'ref', ref: 'customers' }, { id: 'date', label: 'Date', type: 'date' }, { id: 'due', label: 'Pay by', type: 'date' }, { id: 'state', label: 'Status', type: 'select', options: ['Unpaid', 'Paid'] }, { id: 'total', label: 'Total', type: 'money' }], sample: [{ title: 'Meera, last month', customer: 'Meera', total: 1200 }, { title: 'Ravi, last month', customer: 'Ravi', total: 900 }, { title: 'Asha, last month', customer: 'Asha', total: 300 }] },
  ],
  metrics: [{ id: 'people', label: 'Customers', kind: 'count', entity: 'customers' }, { id: 'meals', label: 'Meals', kind: 'count', entity: 'meals' }, { id: 'owed', label: 'Billed', kind: 'sum', entity: 'bills', field: 'total', money: true }],
  billRun: { party: 'customers', rate: 'price', source: 'meals', sourceParty: 'customer', sourceDate: 'date', quantity: 'count', bills: 'bills', billParty: 'customer', billDate: 'date', billAmount: 'total' },
}

const model = normalizeModel(RAW)
const files = renderApp(planApp('A web app for my tiffin service in Pune with monthly bills', { seed: '3' }), model).files

async function logic() {
  const out = await build({
    stdin: { contents: "export { billsFor } from './src/lib/logic'", resolveDir: '/', loader: 'ts' }, bundle: true, write: false, format: 'cjs', logLevel: 'silent',
    plugins: [{ name: 'app', setup(b) {
      b.onResolve({ filter: /^\./ }, a => {
        const parts = (a.importer ? a.importer.replace(/[^/]*$/, '') : '') + a.path
        const stack: string[] = []
        for (const s of parts.split('/')) { if (s === '..') stack.pop(); else if (s && s !== '.') stack.push(s) }
        return { path: stack.join('/'), namespace: 'app' }
      })
      b.onLoad({ filter: /.*/, namespace: 'app' }, a => ({ contents: files[`${a.path}.ts`] ?? files[`${a.path}.tsx`], loader: 'tsx' }))
    } }],
  })
  const module_ = { exports: {} as { billsFor: (store: unknown, month: string) => { bills: Record<string, unknown>[]; noPrice: string[]; already: number } } }
  new Function('module', 'exports', out.outputFiles[0].text)(module_, module_.exports)
  return module_.exports.billsFor
}

describe('monthly bills worked out from what each person took', () => {
  it('is a valid model, and the app carries the bill run', () => {
    expect(validateModel(model)).toEqual([])
    expect(model.billRun?.rate).toBe('price')
    expect(Object.values(files).join('\n')).toContain('Make the bills')
  })

  it('multiplies tiffins by each price, names who has none, and never bills twice', async () => {
    const billsFor = await logic()
    const data = {
      customers: [{ id: 'm', name: 'Meera', price: 80 }, { id: 'a', name: 'Asha' }, { id: 'r', name: 'Ravi', price: 70 }],
      meals: [{ id: '1', customer: 'm', date: '2026-11-02', count: 2 }, { id: '2', customer: 'm', date: '2026-11-03', count: 1 }, { id: '3', customer: 'm', date: '2026-10-30', count: 9 }, { id: '4', customer: 'a', date: '2026-11-02', count: 1 }],
      bills: [] as Record<string, unknown>[],
    }
    const first = billsFor({ data }, '2026-11')
    expect(first.bills).toHaveLength(1)
    expect(first.bills[0]).toMatchObject({ title: 'Meera, 2026-11', customer: 'm', total: 240, state: 'Unpaid', date: '2026-11-30', due: '2026-12-07' })
    expect(first.noPrice).toEqual(['Asha'])
    expect(billsFor({ data: { ...data, bills: [{ id: 'b', ...first.bills[0] }] } }, '2026-11')).toMatchObject({ bills: [], already: 1 })
  })

  it('leaves the app as it was when the parts do not fit', () => {
    expect(normalizeModel({ ...RAW, billRun: { ...RAW.billRun, rate: 'phone' } }).billRun).toBeUndefined()
    expect(normalizeModel({ ...RAW, billRun: undefined }).billRun).toBeUndefined()
  })
})

describe('a plan that leaves the bills to be typed is sent back once', () => {
  const tiffin = 'I keep my customers, mark who takes lunch or dinner each day, and make the monthly bill.'
  const none = { appName: 'T', tagline: '', homeIntro: '', entities: [], metrics: [] }
  it('asks again for a business billed by what is taken, and never fails the build over it', () => {
    const check = billRunReminder(tiffin)
    expect(check(none)).toHaveLength(1)
    expect(check(none)).toEqual([])
  })
  it('leaves other businesses alone', () => {
    for (const other of ['Job cards for my workshop: customer, problem and charges.', 'Udhaar book: who bought on credit and how much they owe.', 'Gym members, plans and daily check-ins.']) {
      expect(billRunReminder(other)(none), other).toEqual([])
    }
  })
})
