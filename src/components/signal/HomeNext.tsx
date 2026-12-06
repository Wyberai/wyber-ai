import Link from 'next/link'
import { SignalNav } from './SignalNav'
import { SignalFooter } from './SignalFooter'
import { DoorLink } from './DoorLink'
import { DoorView } from './DoorView'
import { QuickPrompt } from './QuickPrompt'
import { Theatre } from './Theatre'
import { Faq } from './sections'
import { ScrollStory } from './ScrollStory'
import { LiveFrame } from './LiveFrame'
import { Suite } from './Suite'

/**
 * Homepage prototype. Same facts and the same four doors as the live Signal homepage, a different composition:
 * a paper-coloured page with one ink-coloured button, real apps built on WyberAi instead of illustrations,
 * big numerals on hairlines instead of rows of equal cards, and one dark band for the live build demo.
 * No glow, no gradient, no glass. Scoped to `.hn` (src/styles/home-next.css).
 */

const WAYS: [string, string, string, string, 'door_solve' | 'door_create' | 'door_agencies' | 'door_scroll'][] = [
  ['01', 'Solve a problem', 'Orders, stock, follow-ups, paperwork, or a tool you pay for and barely use.', '/solve', 'door_solve'],
  ['02', 'Build an app', 'Got an idea? Describe it and see a working first version.', '/create', 'door_create'],
  ['03', 'Work for clients', 'Build, get approval, go live on their domain, and send the quote.', '/agencies', 'door_agencies'],
  ['04', 'Just look around', 'See everything it can do. Nothing to fill in.', '#watch', 'door_scroll'],
]

// This page is light unless the visitor chose dark; applied before first paint so a saved dark choice does not flash light.
const THEME_JS = "(function(){try{var t=localStorage.getItem('wyber-sg-theme');if(t==='dark'){document.currentScript.parentElement.setAttribute('data-sg-theme','dark')}}catch(x){}})()"

export function HomeNext({ usd = false }: { usd?: boolean }) {
  return (
    <div className="sg hn" data-sg-theme="light" suppressHydrationWarning>
      <script dangerouslySetInnerHTML={{ __html: THEME_JS }} />
      <a className="sg-skip" href="#hn-main">Skip to content</a>
      <SignalNav defaultTheme="light" />
      <main id="hn-main">
        <DoorView door="home" />

        {/* 1. Hero: the sentence and the prompt on top, the real product running below it */}
        <section className="hn-hero hn-wrap" aria-labelledby="hn-h1">
          <div className="hn-hero-top">
            <h1 id="hn-h1">Describe it.<br />Watch it.<br /><span className="hn-hl">Own it.</span></h1>
            <div className="hn-hero-side">
              <p className="hn-lede">Plain English in, a working app out. The cost is shown before every build, errors are repaired as it goes, and the database is security-checked when you publish.</p>
              <div className="hn-prompt"><QuickPrompt /></div>
              <p className="hn-fine">30 free credits. No card needed to start.</p>
            </div>
          </div>
          <LiveFrame />
          <p className="hn-live-note">Four real builds, live now: a website, a CRM that replaces a rented one, a SaaS and a web app. They are running in the page. Click one to scroll it.</p>
        </section>

        {/* 2. The idea of the product, shown not told: pinned, scroll-driven */}
        <ScrollStory />

        {/* 3. The full suite: every file, the reports, and who it is for */}
        <Suite />

        {/* 4. Four ways in: the same four doors, as a numbered list on hairlines */}
        <section className="hn-wrap hn-ways" aria-labelledby="hn-ways-h">
          <h2 id="hn-ways-h" className="hn-h2">Where do you want to start?</h2>
          <ol className="hn-list">
            {WAYS.map(([n, h, p, href, step]) => (
              <li key={n}>
                <DoorLink className="hn-row" href={href} step={step}>
                  <span className="hn-n">{n}</span>
                  <span className="hn-row-h">{h}</span>
                  <span className="hn-row-p">{p}</span>
                  <span className="hn-arrow" aria-hidden="true">{href.startsWith('#') ? '↓' : '→'}</span>
                </DoorLink>
              </li>
            ))}
          </ol>
        </section>

        {/* 4. The live build demo, in one dark band */}
        <div className="hn-dark sg-island-dark" id="watch">
          <div className="hn-wrap hn-dark-in">
            <h2 className="hn-h2 hn-h2-light">Watch a build happen. Nothing is hidden.</h2>
            <p className="hn-sub">The cost, the repair and the security check are all on screen. This is an illustration of a typical small build; real builds vary by size.</p>
            <Theatre usd={usd} />
          </div>
        </div>

        {/* 5. Why people stay: plain columns, no boxes */}
        <section className="hn-wrap hn-facts" aria-labelledby="hn-facts-h">
          <h2 id="hn-facts-h" className="hn-h2">Built to be trusted</h2>
          <div className="hn-cols">
            <div><h3>Fresh code every time</h3><p>Every project is written from your description, not picked off a shelf.</p></div>
            <div><h3>Self-healing builds</h3><p>When a build hits an error, WyberAi tries to fix it before you see it.</p></div>
            <div><h3>A security scan on publish</h3><p>The app’s database is probed the way an attacker would, and anything exposed is flagged.</p></div>
            <div><h3>You own the code</h3><p>Push it to your own GitHub repository and take it anywhere.</p></div>
          </div>
        </section>

        <div className="hn-wrap hn-faq"><Faq /></div>

        {/* 6. Closer */}
        <section className="hn-close" aria-labelledby="hn-close-h">
          <div className="hn-wrap">
            <h2 id="hn-close-h">Start with a sentence.</h2>
            <p>30 free credits. No card needed.</p>
            <Link className="hn-btn hn-btn-light" href="/signup">Start free <span className="hn-btn-dot" aria-hidden="true">→</span></Link>
          </div>
        </section>
      </main>
      <SignalFooter />
    </div>
  )
}
