// The release check: build each business and use it in a real browser.
//
//   npx vitest run src/lib/release-check                      replays the saved AI answers. Free. Runs with every push.
//   RELEASE_CHECK_AI=all npx vitest run src/lib/release-check asks the AI afresh (this costs money) and saves the answers.
//   RELEASE_CHECK_AI=tiffin,milk ...                          only those businesses.
//
// The free replay catches broken screens, buttons and sums. Only the AI run catches "it did not understand what I asked".
import fs from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import puppeteer, { type Browser } from 'puppeteer-core'
import { BRIEFS, type Brief } from './briefs'
import { CHROME, driveApp, driveSite } from './drive'
import { renderApp } from '../app-spec/render'
import { normalizeModel } from '../app-spec/model'
import type { AppModel, AppSpec } from '../app-spec/types'

// The words the AI wrote for a website are kept, so a replay can build the page again with today's templates.
const written = vi.hoisted(() => ({ args: null as unknown[] | null }))
vi.mock('../website-spec/render', async original => {
  const real = await original<typeof import('../website-spec/render')>()
  return { ...real, renderWebsite: (...args: Parameters<typeof real.renderWebsite>) => { written.args = args; return real.renderWebsite(...args) } }
})

vi.mock('../saas-spec/render', async original => {
  const real = await original<typeof import('../saas-spec/render')>()
  return { ...real, renderSaas: (...args: Parameters<typeof real.renderSaas>) => { written.args = args; return real.renderSaas(...args) } }
})

const FIXTURES = path.join(process.cwd(), 'src/lib/release-check/fixtures')
const asked = (process.env.RELEASE_CHECK_AI ?? '').split(',').map(s => s.trim()).filter(Boolean)
const live = (b: Brief) => asked.includes('all') || asked.includes(b.id)

interface Saved { spec?: AppSpec; model?: AppModel; site?: unknown[] }
const fixtureFile = (b: Brief) => path.join(FIXTURES, `${b.id}.json`)
const spent = { input: 0, output: 0 }

/** The key is read from the machine's own env file and never printed. */
function apiKey(): string {
  if (process.env.ANTHROPIC_API_KEY) return process.env.ANTHROPIC_API_KEY
  for (const file of ['.env.local', '../../../.env.local']) {
    if (!fs.existsSync(file)) continue
    const found = fs.readFileSync(file, 'utf8').match(/^ANTHROPIC_API_KEY=["']?([^"'\r\n]+)/m)?.[1]
    if (found) return found
  }
  throw new Error('No ANTHROPIC_API_KEY on this machine.')
}

/** The same code path as a real first build, with the same model. */
async function askAI(brief: Brief): Promise<Saved> {
  const { default: Anthropic } = await import('@anthropic-ai/sdk')
  const { CODE_MODEL } = await import('../models')
  const client = new Anthropic({ apiKey: apiKey() })
  const write = (max: number) => async (system: string, user: string) => {
    const m = await client.messages.create({ model: CODE_MODEL, max_tokens: max, system, messages: [{ role: 'user', content: user }] })
    const text = m.content.map(b => (b.type === 'text' ? b.text : '')).join('')
    spent.input += m.usage.input_tokens ?? 0
    spent.output += m.usage.output_tokens ?? 0
    return { text, inputTokens: m.usage.input_tokens ?? 0, outputTokens: m.usage.output_tokens ?? 0 }
  }
  const input = { prompt: brief.prompt, seed: `release-check-${brief.id}` }
  if (brief.kind === 'webapp') {
    const { generateApp } = await import('../app-spec/generate')
    const r = await generateApp(input, { writeModel: write(10_000) })
    if (!r.ok) throw new Error(`the build left the templates: ${r.reason.slice(0, 300)}`)
    return { spec: r.spec, model: r.model }
  }
  if (brief.kind === 'saas') {
    const { generateSaas } = await import('../saas-spec/generate')
    const r = await generateSaas(input, { write: write(12_000) })
    if (!r.ok) throw new Error(`the build left the templates: ${r.reason.slice(0, 300)}`)
    return { site: written.args! }
  }
  const { generateWebsite } = await import('../website-spec/generate')
  const r = await generateWebsite(input, { writeCopy: write(8_000) })
  if (!r.ok) throw new Error(`the build left the templates: ${r.reason.slice(0, 300)}`)
  return { site: written.args! }
}

async function sitePages(brief: Brief, site: unknown[]): Promise<Record<string, string>> {
  const { renderWebsite } = await import('../website-spec/render')
  const { makeImmersive } = await import('../immersive-build')
  return makeImmersive(renderWebsite(...(site as Parameters<typeof renderWebsite>)).files, brief.prompt, 'website')
}

/** The database script a SaaS ships, run on a real Postgres engine with the parts Supabase provides stood in. */
async function databaseRuns(sql: string) {
  const { PGlite } = await import('@electric-sql/pglite')
  const db = new PGlite()
  await db.exec(`create schema auth; create table auth.users (id uuid primary key, email text, raw_user_meta_data jsonb);
    create role anon; create role authenticated; create role service_role;
    create function auth.uid() returns uuid language sql as $$ select null::uuid $$;
    create function auth.jwt() returns jsonb language sql as $$ select '{}'::jsonb $$;
    create function auth.role() returns text language sql as $$ select 'authenticated'::text $$;`)
  await db.exec(sql)
  const tables = await db.query<{ relname: string; relrowsecurity: boolean }>("select relname, relrowsecurity from pg_class where relkind = 'r' and relnamespace = 'public'::regnamespace")
  expect(tables.rows.length).toBeGreaterThan(0)
  expect(tables.rows.filter(t => !t.relrowsecurity).map(t => t.relname), 'tables anyone could read').toEqual([])
}

describe.skipIf(!CHROME)('every business can do its job', () => {
  let browser: Browser
  beforeAll(async () => { browser = await puppeteer.launch({ executablePath: CHROME, headless: true }) }, 120_000)
  afterAll(async () => {
    await browser?.close()
    if (spent.output) {
      const { costUsd } = await import('../ai-usage')
      const { CODE_MODEL } = await import('../models')
      process.stdout.write(`\nRELEASE CHECK AI COST: $${costUsd(CODE_MODEL, { input: spent.input, output: spent.output, cacheWrite: 0, cacheRead: 0 })} (${spent.input} in, ${spent.output} out)\n`)
    }
  })

  // A check that never fails proves nothing: take the bill run away and it must say so.
  it('notices an app that cannot do its job', async () => {
    const brief = BRIEFS.find(b => b.id === 'tiffin')!
    const made = JSON.parse(fs.readFileSync(fixtureFile(brief), 'utf8')) as Saved
    const typed = normalizeModel({ ...made.model, billRun: undefined })
    const failures = await driveApp(browser, { ...brief, id: 'tiffin-broken' }, typed, renderApp(made.spec!, typed, '₹').files)
    expect(failures.join(' ')).toContain('cannot work out the bills')
  }, 240_000)

  for (const brief of BRIEFS) {
    const saved = fs.existsSync(fixtureFile(brief))
    it.skipIf(!saved && !live(brief))(brief.id, async () => {
      let made: Saved
      if (live(brief)) {
        made = await askAI(brief)
        fs.mkdirSync(FIXTURES, { recursive: true })
        fs.writeFileSync(fixtureFile(brief), JSON.stringify(made, null, 1) + '\n')
      } else {
        made = JSON.parse(fs.readFileSync(fixtureFile(brief), 'utf8')) as Saved
      }
      if (brief.kind === 'saas') {
        const { renderSaas } = await import('../saas-spec/render')
        const args = made.site as Parameters<typeof renderSaas>
        const pages = renderSaas(...args).files
        expect(await driveApp(browser, brief, args[1].app, pages, 'try the demo')).toEqual([])
        await databaseRuns(pages['backend/database.sql.txt'])
        return
      }
      const failures = brief.kind === 'webapp'
        // Rendered afresh each time, so a change to the templates is what gets tried.
        ? await driveApp(browser, brief, normalizeModel(made.model), renderApp(made.spec!, normalizeModel(made.model), '₹').files)
        : await driveSite(browser, brief, await sitePages(brief, made.site!))
      expect(failures).toEqual([])
    }, 240_000)
  }
})

describe.skipIf(!CHROME)('a website asked for in 3D', () => {
  it('gets the tilting first screen, and still works', async () => {
    const brief = { ...BRIEFS.find(b => b.id === 'bakery-site')!, id: 'bakery-3d' }
    const saved = JSON.parse(fs.readFileSync(path.join(FIXTURES, 'bakery-site.json'), 'utf8')) as Saved
    const files = await sitePages({ ...brief, prompt: `${brief.prompt} Make it 3D.` }, saved.site!)
    expect(files['src/App.tsx']).toContain('<ProductStageHero')
    const browser = await puppeteer.launch({ executablePath: CHROME, headless: true })
    try { expect(await driveSite(browser, brief, files)).toEqual([]) } finally { await browser.close() }
  }, 240_000)
})
