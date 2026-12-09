import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import { buildProjectFiles, atProjectPaths, knowledgeSections, withoutSecrets, codeOnly, CODE_ONLY_FILES, PROJECT_FILE_NAMES, type ProjectRecords } from './build'
import { loadProjectRecords } from './records'
import { PROJECT_RULES_TEMPLATE } from '@/lib/project-rules-template'
import { scanForExposedSecrets } from '@/lib/security-scan'

const empty: ProjectRecords = { name: '', files: {}, knowledge: '', memory: '', publishedUrl: null, requests: [], changes: [], restorePoints: [], builds: [], errors: [] }
// Made up, and put together here so no key-shaped text sits in the repository.
const FAKE_KEY = ['sk', 'live', '51Habcdefghijklmnopqrstuvwxyz0123456789'].join('_')

const shop: ProjectRecords = {
  ...empty,
  name: 'Corner Shop',
  files: {
    'package.json': JSON.stringify({ scripts: { dev: 'vite' }, dependencies: { react: '^18.0.0', '@supabase/supabase-js': '^2' }, devDependencies: { vite: '^5' } }),
    'src/App.jsx': `<Route path="/orders" element={x}/>; const k = import.meta.env.VITE_URL; supabase.from('orders').select(); fetch('https://api.example.test/v1'); <Link to="/orders">o</Link>
// TODO: add refunds`,
    'src/wyber-store.ts': "localStorage.setItem('a', fetch('https://support-file.test'))",
    'supabase/schema.sql': 'create table public.orders (id uuid, total numeric(10,2));\nalter table public.orders enable row level security;\ncreate table notes (id uuid);',
  },
  knowledge: `${PROJECT_RULES_TEMPLATE.replace('- It is done when:', '- It is done when: a customer can order and pay')}\n\n## Project rules\n- Use rupees\nNever change these files: src/App.jsx`,
  memory: 'Dark theme. Orders in Supabase.',
  requests: [{ at: '2026-11-01T10:00:00Z', text: 'Build an order app for my shop' }],
  changes: [{ at: '2026-11-02T10:00:00Z', asked: 'add totals', files: ['src/App.jsx'] }],
  restorePoints: [{ at: '2026-11-03T10:00:00Z', label: 'Before totals' }],
  builds: [{ at: '2026-11-01T10:05:00Z', stage: 'full', model: 'model-x' }],
  errors: [{ at: '2026-11-04T10:00:00Z', message: 'Cannot read total', count: 3 }],
}

describe('the 23 project files', () => {
  it('are always 23, and each says something', () => {
    expect(PROJECT_FILE_NAMES).toHaveLength(23)
    expect(new Set(PROJECT_FILE_NAMES).size).toBe(23)
    for (const records of [empty, shop]) {
      const built = buildProjectFiles(records)
      expect(Object.keys(built).sort()).toEqual([...PROJECT_FILE_NAMES].sort())
      for (const [name, content] of Object.entries(built)) expect(content.trim().length, name).toBeGreaterThan(30)
    }
  })

  it('say when there is nothing, and make nothing up', () => {
    const built = buildProjectFiles(empty)
    expect(built['PRD.md']).toContain('Not written yet')
    expect(built['PRD.md']).toContain('No requests are recorded.')
    expect(built['DECISIONS.md']).toContain('Not written yet')
    expect(built['DIFFS.md']).toContain('No changes are recorded.')
    expect(built['MODELS.md']).toContain('No AI builds are recorded')
    expect(built['ROLLBACK.md']).toContain('No restore points are saved.')
    expect(built['BUGS.md']).toContain('That is not proof there are none.')
    expect(built['DATABASE_SCHEMA.md']).toContain('No table definitions were found')
    expect(built['CHECKLIST.md']).not.toContain('- [x] The app is published')
    expect(built['CHECKLIST.md']).not.toContain('- [x] Row-level security')
  })

  it('report errors that could not be read as unread, not as none', () => {
    const built = buildProjectFiles({ ...empty, errors: null })
    expect(built['BUGS.md']).toContain('could not be read')
    expect(built['HANDOVER.md']).toContain('could not be read')
    expect(built['BUGS.md']).not.toContain('None recorded')
  })

  it('are written from the code', () => {
    const built = buildProjectFiles(shop)
    expect(built['ARCHITECTURE.md']).toContain('Route `/orders`')
    expect(built['ARCHITECTURE.md']).toContain('api.example.test')
    expect(built['ARCHITECTURE.md']).not.toContain('support-file.test')
    expect(built['TECH_STACK.md']).toContain('react ^18.0.0')
    expect(built['DEPENDENCIES.md']).toContain('vite ^5')
    expect(built['.env.example']).toContain('VITE_URL=')
    expect(built['USER_FLOWS.md']).toContain('`src/App.jsx` leads to `/orders`')
    expect(built['FLOW.md']).toContain('orders: `src/App.jsx`')
    expect(built['ROADMAP.md']).toContain('add refunds')
    expect(built['DATABASE_SCHEMA.md']).toMatch(/### notes[\s\S]*?\*\*not found\*\*[\s\S]*?### orders[\s\S]*?files: yes/)
    // One table without it means the box stays empty.
    expect(built['CHECKLIST.md']).toContain('- [ ] Row-level security')
  })

  it('are written from what the person typed and what happened', () => {
    const built = buildProjectFiles(shop)
    expect(built['PRD.md']).toContain('Build an order app for my shop')
    expect(built['ACCEPTANCE_CRITERIA.md']).toContain('a customer can order and pay')
    expect(built['CONSTRAINTS.md']).toContain('Use rupees')
    expect(built['CONSTRAINTS.md']).toContain('- `src/App.jsx`')
    expect(built['AGENTS.md']).toContain('Use rupees')
    expect(built['HANDOVER.md']).toContain('Dark theme. Orders in Supabase.')
    expect(built['BUGS.md']).toContain('Cannot read total (seen 3 times)')
    expect(built['DIFFS.md']).toContain('Asked: add totals')
    expect(built['MODELS.md']).toContain('model-x (full)')
    expect(built['ROLLBACK.md']).toContain('2026-11-03: Before totals')
  })

  it('treat the untouched starter headings as not written', () => {
    expect([...knowledgeSections(PROJECT_RULES_TEMPLATE).keys()]).toEqual(['project rules'])
    const built = buildProjectFiles({ ...empty, knowledge: PROJECT_RULES_TEMPLATE })
    expect(built['PRD.md']).toContain('Not written yet')
    expect(built['DECISIONS.md']).toContain('Not written yet')
  })

  it('never carry a secret key that was typed or logged', () => {
    const at = '2026-11-01T00:00:00Z'
    const built = buildProjectFiles({
      ...shop,
      knowledge: `## What this app must do\nUse the key ${FAKE_KEY}\nSell bread`, memory: `key ${FAKE_KEY}`,
      requests: [{ at, text: `connect with ${FAKE_KEY}` }], changes: [{ at, asked: FAKE_KEY, files: ['a'] }],
      errors: [{ at, message: `bad key ${FAKE_KEY}`, count: 1 }], restorePoints: [{ at, label: FAKE_KEY }],
    })
    expect(scanForExposedSecrets({ k: { content: FAKE_KEY } }).ok).toBe(false)
    expect(JSON.stringify(built)).not.toContain(FAKE_KEY)
    expect(built['PRD.md']).toContain('Sell bread')
    expect(withoutSecrets(`a\n${FAKE_KEY}\nb`).split('\n')).toHaveLength(3)
  })

  it('sit in their own folder, so they do not replace a project’s own files', () => {
    for (const path of Object.keys(atProjectPaths(buildProjectFiles(empty)))) expect(path.startsWith('docs/wyber/')).toBe(true)
  })
})

describe('gathering the records', () => {
  const db = (tables: Record<string, unknown[] | 'broken'>) => ({
    from: (table: string) => {
      const q = {
        select: () => q, eq: () => q, filter: () => q, order: () => q,
        limit: async () => (tables[table] === 'broken' ? { data: null, error: { message: 'x' } } : { data: tables[table] ?? [], error: null }),
      }
      return q
    },
  })
  const row = { id: 'p', user_id: 'u', name: 'n', files: {}, is_public: false, published_url: 'https://old.test' }

  it('pairs each change with the request before it, oldest first', async () => {
    const records = await loadProjectRecords(db({ project_messages: [
      { role: 'assistant', content: 'done', files_changed: ['b'], created_at: '4' }, { role: 'user', content: 'second', files_changed: null, created_at: '3' },
      { role: 'assistant', content: 'done', files_changed: ['a'], created_at: '2' }, { role: 'user', content: 'first', files_changed: null, created_at: '1' },
    ] }), row)
    expect(records.requests.map(r => r.text)).toEqual(['first', 'second'])
    expect(records.changes.map(c => [c.asked, c.files])).toEqual([['first', ['a']], ['second', ['b']]])
    expect(records.publishedUrl).toBeNull() // not public, whatever an old address says
  })
  it('marks unreadable error reports as unread', async () => {
    expect((await loadProjectRecords(db({ notifications: 'broken', project_messages: 'broken' }), row)).errors).toBeNull()
  })
})

describe('where the files go', () => {
  const read = (p: string) => fs.readFileSync(p, 'utf8')
  it('into downloads, pushes and the editor, only after the access checks', () => {
    const places = [['src/app/api/export/route.ts', 'canEditProject'], ['src/app/api/github/route.ts', 'project.user_id !== user.id'], ['src/app/api/projects/guide/route.ts', 'canEditProject']]
    for (const [path, check] of places) {
      const source = read(path)
      expect(source.lastIndexOf('loadProjectRecords('), path).toBeGreaterThan(source.lastIndexOf(check))
    }
    const push = read('src/app/api/github/route.ts')
    // The key check runs over the documents too.
    expect(push.indexOf('atProjectPaths(')).toBeLessThan(push.indexOf('const secrets = scanForExposedSecrets(toPush)'))
    expect(read('src/components/editor/KnowledgePanel.tsx')).toContain('<ProjectGuide ')
  })
  it('tells the person before a push that their requests go with it', () => {
    expect(read('src/components/github/GitHubPanel.tsx')).toContain('They quote your requests and project knowledge')
  })
  it('never into the published app', () => {
    expect(read('src/app/api/publish/route.ts')).not.toContain('project-files')
  })
})

describe('what a repository anyone can read receives', () => {
  it('holds nothing the person typed and nothing recorded about them', () => {
    const typed = 'ZEBRA-CUSTOMER-NOTE'
    const built = buildProjectFiles({
      name: 'Shop', files: { 'src/App.tsx': { content: 'export default () => null' } },
      knowledge: `## What this app must do\n${typed}\n\n## Project rules\n${typed}\n\n## User flows\n${typed}`,
      memory: typed, publishedUrl: null,
      requests: [{ at: '2026-12-01', text: typed }], changes: [{ at: '2026-12-01', asked: typed, files: ['src/App.tsx'] }],
      restorePoints: [{ at: '2026-12-01', label: typed }], builds: [], errors: [{ at: '2026-12-01', message: typed, count: 1 }],
    })
    expect(Object.values(built).join('\n')).toContain(typed)
    const shared = atProjectPaths(codeOnly(built))
    expect(Object.keys(shared)).toHaveLength(CODE_ONLY_FILES.length)
    expect(Object.values(shared).join('\n')).not.toContain(typed)
  })
})
