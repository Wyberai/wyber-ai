// @vitest-environment node
// Developer mode against REAL projects, not the ones our own generator makes. It never changes a project: it reads the folders you name,
// runs every offline action on them, and writes what each one said to a folder, so a person can check the findings against the code.
//   $env:DEVMODE_PROJECTS = "C:/path/one;C:/path/two"; $env:DEVMODE_OUT = "C:/path/to/output"
//   npx vitest run src/lib/dev-actions/real-world.local.test.ts
// Skipped unless DEVMODE_PROJECTS is set. The only assertion is that no action crashes on code it was not written for.
import { describe, it, expect } from 'vitest'
import { readdirSync, readFileSync, statSync, writeFileSync, mkdirSync } from 'node:fs'
import { join, relative, basename, sep } from 'node:path'
import { runAction } from './run'
import type { ProjectFiles } from './types'

const roots = (process.env.DEVMODE_PROJECTS ?? '').split(';').map(s => s.trim()).filter(Boolean)
const out = process.env.DEVMODE_OUT
const maybe = roots.length ? describe : describe.skip

const SKIP_DIR = /^(node_modules|\.next|\.git|dist|build|out|coverage|\.vercel|\.turbo|\.expo|android|ios|__pycache__|\.venv|venv|target|public|assets|images|img|\.cache)$/i
const WANT = /\.(tsx?|jsx?|mjs|cjs|vue|svelte|html|css|json|sql|md|env|example|toml|yml|yaml)$|^\.env/i
const SKIP_FILE = /(package-lock|pnpm-lock|yarn\.lock|\.min\.|\.map$|\.d\.ts$|tsconfig\.tsbuildinfo)/i
const MAX_FILES = 600, MAX_BYTES = 150_000

function load(root: string): ProjectFiles {
  const files: ProjectFiles = {}
  const walk = (dir: string) => {
    if (Object.keys(files).length >= MAX_FILES) return
    for (const name of readdirSync(dir)) {
      const full = join(dir, name)
      let st; try { st = statSync(full) } catch { continue }
      if (st.isDirectory()) { if (!SKIP_DIR.test(name)) walk(full); continue }
      if (!WANT.test(name) || SKIP_FILE.test(name) || st.size > MAX_BYTES) continue
      if (Object.keys(files).length >= MAX_FILES) return
      try { files[relative(root, full).split(sep).join('/')] = { content: readFileSync(full, 'utf8') } } catch { /* unreadable file: left out */ }
    }
  }
  walk(root)
  return files
}

// Every action that needs neither AI nor a live address.
const OFFLINE = ['secrets-sweep', 'auth-review', 'env-doctor', 'cost-estimate', 'a11y', 'links-forms', 'responsive', 'data-ready', 'payments-ready', 'business-ready', 'deps-audit']
const deps = { fetcher: async () => new Response('{"vulns":[]}') }

maybe('Developer mode on real projects', () => {
  for (const root of roots) {
    const name = basename(root)
    it(`${name}: every offline action answers without crashing`, async () => {
      const files = load(root)
      expect(Object.keys(files).length, `${root} has no readable files`).toBeGreaterThan(0)
      const report: Record<string, unknown> = { project: name, files: Object.keys(files).length, actions: {} as Record<string, unknown> }
      for (const id of OFFLINE) {
        const r = await runAction(id, { name, files, publishedUrl: null, publishedHtml: null, previousFiles: null }, deps).catch(e => { throw new Error(`${id} crashed on ${name}: ${e instanceof Error ? e.stack : e}`) })
        ;(report.actions as Record<string, unknown>)[id] = { summary: r.summary, score: r.score, findings: r.findings.map(f => ({ id: f.id, severity: f.severity, title: f.title, where: f.where, detail: f.detail.slice(0, 220) })), passed: r.passed, notChecked: r.notChecked }
        expect(r.markdown, id).not.toMatch(/undefined|\[object Object\]|NaN/)
      }
      if (out) { mkdirSync(out, { recursive: true }); writeFileSync(join(out, `${name}.json`), JSON.stringify(report, null, 2)) }
    }, 120_000)
  }
})
