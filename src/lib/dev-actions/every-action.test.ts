import { describe, it, expect } from 'vitest'
import { DEMO_APPS } from '../app-spec/demo-models'
import { planApp, renderApp } from '../app-spec'
import { RUNNABLE_IDS, actionById } from './registry'
import { runAction } from './run'
import type { ActionContext, ProjectFiles } from './types'

// Every Developer mode action, run on real apps made by the builder's own generator: each must give a report, and a freshly built app must not be
// accused of things that are plainly not true of it.
const apps = DEMO_APPS.map(d => ({ key: d.key, files: renderApp(planApp(d.prompt, { seed: d.seed }), d.model).files as unknown as ProjectFiles }))
const deps = {
  generate: async () => ({ files: [], tests: [], workflow: '', productHunt: '', linkedin: '', x: '', pressRelease: '', summary: 'x', changes: [], records: [] }),
  fetcher: async () => new Response('{"vulns":[]}'),
  probe: { resolve: async () => ['93.184.216.34'], fetcher: async () => new Response('<html></html>', { headers: { 'content-type': 'text/html' } }) },
  browse: async (_h: string, width: number) => ({ width, textLength: 400, scrollWidth: width, errors: [], clicked: 2, broke: [] }),
}
const ctx = (files: ProjectFiles): ActionContext => ({ name: 'Sample', files, publishedUrl: 'https://wyberai.com/app/sample', publishedHtml: '<html></html>', previousFiles: {} })

describe('every action on generated apps', () => {
  it('has apps to test', () => { expect(apps.length).toBeGreaterThanOrEqual(3) })

  for (const app of apps) {
    it(`${app.key}: every action returns a readable report`, async () => {
      for (const id of RUNNABLE_IDS) {
        if (id === 'team-crm') continue // needs a connected database; tested in lib/team-kit
        const r = await runAction(id, ctx(app.files), deps).catch(e => { throw new Error(`${id}: ${e.message}`) })
        expect(r.actionId, id).toBe(id)
        expect(r.summary.length, id).toBeGreaterThan(10)
        expect(r.markdown, id).toContain('#')
        expect(r.markdown, id).not.toMatch(/undefined|\[object Object\]|NaN/)
        for (const f of r.findings) { expect(f.title.length, `${id}/${f.id}`).toBeGreaterThan(5); expect(f.detail.length, `${id}/${f.id}`).toBeGreaterThan(5) }
        expect(actionById(id)?.credits, id).toBeGreaterThan(0)
      }
    })

    it(`${app.key}: no false alarm about keys in a freshly built app`, async () => {
      const r = await runAction('secrets-sweep', ctx(app.files), deps)
      expect(r.findings.filter(f => f.severity === 'critical')).toEqual([])
    })
  }

  it('prints what the checks say about the first app, for a human to read', async () => {
    for (const id of ['business-ready', 'data-ready', 'payments-ready', 'auth-review', 'a11y', 'links-forms', 'responsive', 'env-doctor']) {
      const r = await runAction(id, ctx(apps[0].files), deps)
      console.log(`[${apps[0].key}] ${id}: ${r.summary} | ${r.findings.map(f => `${f.severity}:${f.id}${f.where ? '@' + f.where : ''}`).join(', ')}`)
    }
  })
})

describe('no false alarms found on 7 Dec', () => {
  it('a CSV import and a file download are not reported as lost uploads', async () => {
    const r = await runAction('data-ready', ctx({ 'src/a.tsx': '<input type="file" accept=".csv,text/csv" />\nconst u = URL.createObjectURL(new Blob([x]))' }), deps)
    expect(r.findings.map(f => f.id)).not.toContain('upload-not-saved')
  })
  it('a photo that is only previewed still is', async () => {
    const r = await runAction('data-ready', ctx({ 'src/a.tsx': '<input type="file" accept="image/*" />\nconst u = URL.createObjectURL(file)' }), deps)
    expect(r.findings.map(f => f.id)).toContain('upload-not-saved')
  })
  it('one shared label that points at each field variant counts', async () => {
    const r = await runAction('a11y', ctx({ 'src/F.tsx': '<label htmlFor={id}>x</label>{a ? <select id={id}></select> : <textarea id={id}></textarea>}' }), deps)
    expect(r.findings.map(f => f.id)).not.toContain('a11y-label')
  })
  it('a field with no label is still reported', async () => {
    const r = await runAction('a11y', ctx({ 'src/F.tsx': '<input id="q" type="text">' }), deps)
    expect(r.findings.map(f => f.id)).toContain('a11y-label')
  })
})
