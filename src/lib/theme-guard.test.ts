import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'

/**
 * On 2026-11-09 the WyberCode and Tech Expo banners were invisible in light mode: they used the older --brand-text colour
 * variable, which has only a dark-theme value (near-white), on a pale background. The Signal theme remaps only its own
 * --sg-* variables, so anything placed on a Signal page must use those (or be a dark island that stays dark on purpose).
 */
const read = (p: string) => fs.readFileSync(path.join(process.cwd(), p), 'utf8')

describe('light mode', () => {
  it('the announcement banners use Signal theme tokens, not the dark-only --brand-text', () => {
    const src = read('src/components/shared/LaunchStrip.tsx') + read('src/components/signal/StripClient.tsx')
    // Dec 2026: the strip is an ink bar with the page colour as its text, so it is readable in both themes by construction.
    expect(src).toContain('var(--sg-ink')
    expect(src).toContain('var(--sg-bg')
    expect(src).not.toMatch(/color:\s*'var\(--brand-text/)
  })

  it('the pricing page follows the light and dark switch with Signal tokens (it was a dark island until Dec 2026)', () => {
    const client = read('src/app/pricing/PricingClient.tsx')
    expect(client).toContain('var(--sg-ink)')
    expect(client).not.toMatch(/color:\s*'var\(--brand-text/)
  })

  it('the island is not a .sg element (the theme switch sets data-sg-theme on every .sg)', () => {
    expect(read('src/app/pricing/page.tsx')).not.toMatch(/className="sg [^"]*sg-island-dark|className="sg-island-dark sg"/)
  })

  it('the wordmark uses a darker sky for "Ai" on a light page', () => {
    expect(read('src/components/shared/WyberLogo.tsx')).toMatch(/theme === 'onLight' \? '#0369a1'/)
  })

  it('the Signal header and footer logo follow the page theme (the footer wordmark was white on light on 2026-11-18)', () => {
    for (const f of ['src/components/signal/SignalNav.tsx', 'src/components/signal/SignalFooter.tsx']) {
      expect(read(f)).toMatch(/<WyberLogo[^>]*theme="auto"/)
    }
    const logo = read('src/components/shared/WyberLogo.tsx')
    expect(logo).toContain("'var(--sg-ink, var(--app-text))'")
    expect(logo).toContain("'var(--sg-hot, var(--app-accent))'")
  })

  it('every page built on the Signal shell uses the shell logo, never a hard-coded white wordmark', () => {
    const post = read('src/components/signal/PostShell.tsx')
    expect(post).toContain('SignalFrame')
    expect(post).not.toContain('WyberLogo')
  })
})
