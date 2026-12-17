import { describe, it, expect } from 'vitest'
import { headlessBrowse } from './headless'
import { browserRun } from './browser-run'

// Runs a REAL browser, so it only runs where one is named: LOCAL_CHROME_PATH=... npx vitest run src/lib/dev-actions/headless.local.test.ts
const run = process.env.LOCAL_CHROME_PATH ? describe : describe.skip

const page = (body: string, script = '') => `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body>${body}<script>${script}</script></body></html>`

run('real browser run', () => {
  const ctx = (publishedHtml: string) => ({ name: 'x', files: {}, publishedUrl: 'https://wyberai.com/app/x', publishedHtml })
  const ids = (r: { findings: { id: string }[] }) => r.findings.map(f => f.id).sort()

  it('passes a healthy page that saves to browser storage, and presses its buttons', async () => {
    const r = await browserRun(ctx(page('<h1>Clinic Desk appointments today</h1><button onclick="localStorage.setItem(\'a\',\'1\')">Appointments</button>', 'localStorage.setItem("seen","1")')), headlessBrowse)
    expect(ids(r)).toEqual([])
    expect(r.passed.join(' ')).toMatch(/Pressed [1-9]/)
  }, 90_000)

  it('finds a crash on load, a too-wide page and a button that breaks it', async () => {
    const r = await browserRun(ctx(page('<div style="width:900px">A page that is far too wide for a phone screen</div><button onclick="missing.thing()">Menu</button>', 'setTimeout(function(){ null.x }, 10)')), headlessBrowse)
    expect(ids(r)).toEqual(['button-breaks', 'script-errors', 'wider-than-phone'])
  }, 90_000)

  it('sees an empty page, and never presses a button that deletes', async () => {
    const empty = await browserRun(ctx(page('<div id="root"></div>')), headlessBrowse)
    expect(ids(empty)).toContain('blank-page')
    const risky = await browserRun(ctx(page('<h1>Account settings for your shop</h1><button onclick="document.body.innerHTML=\'\'">Delete everything</button>')), headlessBrowse)
    expect(ids(risky)).toEqual([])
  }, 90_000)
})
