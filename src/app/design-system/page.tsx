import type { Metadata } from 'next'
import { SignalFrame } from '@/components/signal/SignalFrame'
import Link from 'next/link'
import { Button } from '@/components/ui/Button'

// The parts every page is built from, shown in the page's own theme (use the toggle in the nav for dark).
// Internal reference and test page. Kept out of search.
export const metadata: Metadata = { title: 'Design system', robots: { index: false, follow: false } }

const SWATCHES: [string, string][] = [['--sg-bg', 'Page'], ['--sg-bg2', 'Page, deeper'], ['--sg-card', 'Card'], ['--sg-ink', 'Ink'], ['--sg-ink2', 'Ink, softer'], ['--sg-ink3', 'Ink, quiet'], ['--sg-brand', 'Accent'], ['--sg-line', 'Hairline']]

export default function DesignSystemPage() {
  return (
    <SignalFrame>
      <div className="sg-wrap" style={{ paddingTop: 56, paddingBottom: 96, display: 'grid', gap: 64 }}>
        <header>
          <span className="sg-mono sg-eyebrow">Design system</span>
          <h1 style={{ fontSize: 'clamp(40px, 6vw, 84px)', marginTop: 14, maxWidth: '14ch' }}>One set of parts, every page.</h1>
          <p className="sg-lede" style={{ margin: '16px 0 0', maxWidth: '52ch' }}>Type, colour, buttons, fields and cards, in the theme you are viewing. Flip the toggle in the nav to check both.</p>
        </header>

        <section aria-labelledby="ds-type">
          <h2 id="ds-type" className="sg-mono" style={{ marginBottom: 20 }}>Type</h2>
          <div style={{ display: 'grid', gap: 18 }}>
            <p style={{ font: '640 clamp(48px, 8vw, 112px)/.98 var(--font-display)', letterSpacing: '-.022em' }}>Describe it. Watch it.</p>
            <p style={{ font: '640 clamp(32px, 4.4vw, 56px)/1.04 var(--font-display)', letterSpacing: '-.022em' }}>Plain words in, a working app out</p>
            <p style={{ font: '600 24px/1.2 var(--font-display)' }}>Section title, Bricolage Grotesque</p>
            <p style={{ maxWidth: '60ch', color: 'var(--sg-ink2)', fontSize: 18 }}>Body text is Instrument Sans: open, slightly narrow, easy to read at length. The cost is shown before every build, errors are repaired as it goes, and the database is security-checked when you publish.</p>
            <p className="sg-mono">Labels and numbers, Geist Mono · 12 / 0.08em</p>
          </div>
        </section>

        <section aria-labelledby="ds-colour">
          <h2 id="ds-colour" className="sg-mono" style={{ marginBottom: 20 }}>Colour</h2>
          <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))', gap: 12 }}>
            {SWATCHES.map(([v, n]) => (
              <li key={v} style={{ border: '1px solid var(--sg-line)', borderRadius: 12, overflow: 'hidden' }}>
                <div style={{ height: 64, background: `var(${v})`, borderBottom: '1px solid var(--sg-line)' }} />
                <div style={{ padding: '10px 12px' }}><b style={{ display: 'block', fontSize: 14 }}>{n}</b><code className="sg-mono" style={{ textTransform: 'none', letterSpacing: 0 }}>{v}</code></div>
              </li>
            ))}
          </ul>
        </section>

        <section aria-labelledby="ds-btn">
          <h2 id="ds-btn" className="sg-mono" style={{ marginBottom: 20 }}>Buttons</h2>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 14, alignItems: 'center' }}>
            <Button href="/signup" arrow>Start free</Button>
            <Button href="/pricing" variant="ghost">See pricing</Button>
            <Button href="/create" variant="accent" arrow>Build an app</Button>
            <Button size="sm">Small</Button>
            <Button size="lg" arrow>Large</Button>
            <Button disabled>Disabled</Button>
          </div>
        </section>

        <section aria-labelledby="ds-form">
          <h2 id="ds-form" className="sg-mono" style={{ marginBottom: 20 }}>Fields</h2>
          <form className="sg-ds-form" style={{ display: 'grid', gap: 14, maxWidth: 420 }}>
            <label style={{ display: 'grid', gap: 6, fontSize: 14 }}>Email<input className="sg-input" type="email" placeholder="you@example.com" /></label>
            <label style={{ display: 'grid', gap: 6, fontSize: 14 }}>What do you want to build?<textarea className="sg-input" rows={3} placeholder="Track who has not paid me" /></label>
            <Button arrow>Send</Button>
          </form>
        </section>

        <section aria-labelledby="ds-card">
          <h2 id="ds-card" className="sg-mono" style={{ marginBottom: 20 }}>Cards</h2>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 14 }}>
            <div className="sg-card"><h3>Plain card</h3><p>Hairline border, flat surface, 16px corners. No glow.</p></div>
            <Link className="sg-card sg-type" href="/create"><h3>Link card</h3><p>Lifts a few pixels and the border turns to accent on hover.</p></Link>
            <div className="sg-card" style={{ borderColor: 'var(--sg-ink)', borderWidth: 2 }}><h3>Emphasised card</h3><p>One per screen: the thing you want chosen.</p></div>
          </div>
        </section>
      </div>
    </SignalFrame>
  )
}
