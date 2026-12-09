import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { currencyForZone, projectLabels } from './defaults'
import { CURRENCIES } from './quote'

describe('agency defaults', () => {
  it('opens a quote in rupees in India and dollars when unsure', () => {
    expect(currencyForZone('Asia/Kolkata', CURRENCIES)).toBe('INR')
    expect(currencyForZone('Asia/Calcutta', CURRENCIES)).toBe('INR')
    expect(currencyForZone(undefined, CURRENCIES)).toBe('USD')
    expect(currencyForZone('Asia/Kolkata', ['USD'])).toBe('USD')
  })

  it('tells projects with the same name apart', () => {
    const labels = projectLabels([
      { id: 'aaaa1111', name: 'Shop', updated_at: '2026-12-08T05:00:00Z' },
      { id: 'bbbb2222', name: 'Shop', updated_at: '2026-12-07T05:00:00Z' },
      { id: 'cccc3333', name: 'Shop', updated_at: '2026-12-07T05:00:00Z' },
      { id: 'dddd4444', name: 'Bakery', updated_at: null },
    ])
    expect(new Set(labels.values()).size).toBe(4)
    expect(labels.get('dddd4444')).toBe('Bakery')
  })

  it("keeps our own chat and name off the pages an agency's client sees", () => {
    const src = (p: string) => readFileSync(join(__dirname, '../..', p), 'utf8')
    expect(src('components/shared/PlatformChrome.tsx')).toMatch(/WHITE_LABEL_ROUTES = \[[^\]]*'\/client\/'[^\]]*'\/brief\/'/)
    for (const page of ['app/client/[slug]/page.tsx', 'app/client/[slug]/quote/[quoteId]/page.tsx', 'app/brief/[token]/page.tsx']) {
      expect(src(page)).toMatch(/title: \{ absolute:/)
    }
  })
})
