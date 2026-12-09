import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { planImport, needsConfirmation } from './collect'

const entry = (path: string, content: string) => ({ path, read: async () => content })

describe('what is in an imported project', () => {
  it('says which pages, tables, server files and packages were found', async () => {
    const plan = await planImport([
      entry('package.json', JSON.stringify({ dependencies: { react: '^18', 'react-router-dom': '^6' } })),
      entry('src/App.tsx', 'export default () => <Routes><Route path="/" element={<Home />} /><Route path="/orders" element={<Orders />} /><Route path="*" element={null} /></Routes>'),
      entry('src/pages/Orders.tsx', 'export default () => null'),
      entry('api/send.ts', 'export default () => {}'),
      entry('db/schema.sql', 'create table public.orders (id uuid, total numeric(10,2));'),
    ], { source: 'zip', maxFiles: 150 })
    expect(plan.ok).toBe(true)
    expect(plan.report!.overview).toEqual([
      'Page addresses: /, /orders',
      'Screen files: Orders',
      'Server code: 1 file',
      'Database tables defined: orders',
      'Packages (2): react, react-router-dom',
    ])
  })

  it('says plainly when there is no server code or database, and shortens long lists', async () => {
    const deps = Object.fromEntries(Array.from({ length: 12 }, (_, i) => [`pkg-${String(i).padStart(2, '0')}`, '1']))
    const plan = await planImport([entry('package.json', JSON.stringify({ dependencies: { react: '1', ...deps } })), entry('src/App.tsx', 'export default () => null')], { source: 'zip', maxFiles: 150 })
    expect(plan.report!.overview).toContain('Server code: none found')
    expect(plan.report!.overview).toContain('Database tables defined: none found')
    expect(plan.report!.overview.at(-1)).toMatch(/^Packages \(13\): .* and 5 more$/)
  })

  it('does not by itself force a confirmation step', () => {
    expect(needsConfirmation({ technology: 'React', kept: 2, leftOut: [], notes: [], changed: [], overview: ['Server code: none found'] })).toBe(false)
  })

  it('is shown before the import', () => {
    expect(readFileSync('src/components/dashboard/ImportReportView.tsx', 'utf8')).toContain('What is in it')
  })
})
