import { describe, it, expect } from 'vitest'
import { paymentsExportNote } from './export-note'
import { clientSource, CLIENT_PATH, detachPayments } from './client-file'
import { configFileContent, parseCheckout } from './config'

const cfg = () => { const r = parseCheckout({ provider: 'dodo', mode: 'live', currency: 'USD', items: { pro: { name: 'Pro <plan>', amount: 2900, productId: 'pdt_abc' } } }); if (!r.ok) throw new Error(r.error); return configFileContent(r.checkout) }
const files = () => ({ 'app-functions.json': cfg(), [CLIENT_PATH]: clientSource('11111111-1111-4111-8111-111111111111', 'https://wyberai.com', 'dodo') })

describe('the note that goes into a download', () => {
  it('says what the app depends on, lists the items, and tells the person what to do to leave', () => {
    const n = paymentsExportNote(files())!
    expect(n).toContain('Dodo Payments')
    expect(n).toContain('are **not** in these files')
    expect(n).toContain('- `pro`: Pro <plan>, 29.00 USD')
    expect(n).toMatch(/while the gateway is reachable/)
    expect(n).toMatch(/Never put a secret key/)
  })
  it('is not written for a project without payments, or for a copy that was never connected', () => {
    expect(paymentsExportNote({ 'src/App.tsx': 'x' })).toBeNull()
    expect(paymentsExportNote(detachPayments(files()) as ReturnType<typeof files>)).toBeNull()
  })
})
