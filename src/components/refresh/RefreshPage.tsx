import Link from 'next/link'
import { AutoPlay } from './AutoPlay'
import type { CSSProperties } from 'react'
import { RfFooter } from './RfFooter'
import { TICKER, FAQ, HERO } from '@/content/refresh/home'
import { ACTIVE_SKIN } from '@/ui/skin'
import { InkField } from './InkField'
import { RfHero } from './RfHero'
import { OpenHero } from './OpenHero'
import { HomeHero } from './HomeHero'
import { PricingStrip } from './PricingStrip'
import type { HomePersonal } from '@/lib/home-personal'
import { RfNav } from './RfNav'
import { RfFx } from './RfFx'
import { Journey } from './Journey'
import { DeviceWall } from './DeviceWall'
import { ReplaceTile, AgencyTile, ScanTile, MarketTile, EditorTile } from './BentoTiles'

const THEME_JS = "(function(){try{var t=localStorage.getItem('wyber-sg-theme');if(t==='dark'){document.currentScript.parentElement.setAttribute('data-theme','dark')}}catch(x){}})()"
const I = (n: number) => ({ '--i': n } as CSSProperties)
const K = (n: number) => ({ '--k': n } as CSSProperties)
const TO = (n: number) => ({ '--to': n } as CSSProperties)
const Arrow = () => <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" width="16" height="16" aria-hidden="true"><path d="M3 8h10M9 4l4 4-4 4" /></svg>
const Tick = () => <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M4 10.5l4 4 8-9" /></svg>



/**
 * variant "plan": the homepage as planned: the logo opens onto the live build, no ticker, one compact bar.
 * variant "v2": the previous iteration (giant logo that shrinks into the bar, build card, ticker), kept for comparison at /refresh/v2.
 */
export function RefreshPage({ variant = 'plan', personal }: { variant?: 'plan' | 'v2'; personal?: HomePersonal } = {}) {
  const plan = variant === 'plan'
  return (
    <div className={plan ? 'rf rf-plan' : 'rf'} data-theme="light" data-skin={ACTIVE_SKIN} suppressHydrationWarning>
      <script dangerouslySetInnerHTML={{ __html: THEME_JS }} />
      <a className="rf-skip" href="#rf-main">Skip to content</a>
      <RfFx />
      <InkField />

      {!plan && (
        <>
        {/* The one logo: giant in the hero, then it lands in the bar as you scroll (a scroll-driven animation, no script). */}
        <Link href="/" className="rf-logo" aria-label="WyberAi home">
          <svg viewBox="0 0 32 32" fill="none" aria-hidden="true"><rect width="32" height="32" rx="8" fill="#0EA5E9" /><path d="M20 7L11 16L20 25" stroke="white" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" /><path d="M23 11L28 16L23 21" stroke="white" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" opacity=".4" /></svg>
          <b>Wyber<i>Ai</i></b>
        </Link>

        </>
      )}
      {plan ? <RfNav compact themeToggle lateLogo /> : <RfNav />}

      <main id="rf-main">
        {plan ? (personal ? <HomeHero segment={personal.segment} intentPrior={personal.intentPrior} initialDoor={personal.initialDoor} initialAsking={personal.initialAsking} /> : <OpenHero />) : (
          <section className="rf-hero" aria-labelledby="rf-h1">
            <div className="rf-wrap">
              <RfHero
                heading={<div><h1 id="rf-h1" className="rf-h1"><span>Describe it.</span> <span>Watch it.</span> <span><em>Own it.</em></span></h1></div>}
                lede={<p className="rf-lede">{HERO.lede}</p>}
                fine={<p className="rf-fine">{HERO.fine}</p>}
              />
            </div>
          </section>
        )}

        {!plan && (
          <div className="rf-ticker" aria-label="What you get">
            <ul>{[...TICKER, ...TICKER].map((t, i) => <li key={i} aria-hidden={i >= TICKER.length}>{t}</li>)}</ul>
          </div>
        )}

        {plan && <AutoPlay />}
        <Journey />

        <section className="rf-story rf-wrap rf-fallback" aria-labelledby="rf-story-h">
          <p className="rf-eyebrow">How a build goes</p>
          <h2 id="rf-story-h" className="rf-sec-h">From a sentence to a live app, in four steps.</h2>
          <div className="rf-stack">
            <article className="rf-step" style={I(0)}>
              <div><span className="rf-num" aria-hidden="true">01</span><h3>Describe it</h3><p className="rf-body">Write what the app should do, the way you would tell a colleague. No forms, no jargon, no template to pick.</p></div>
              <div><div className="rf-stage"><div className="rf-bubble"><span className="rf-typed">A tracker for invoices my clients have not paid</span></div><p className="rf-cap">An illustration of a typical prompt.</p></div></div>
            </article>
            <article className="rf-step" style={I(1)}>
              <div><span className="rf-num" aria-hidden="true">02</span><h3>See the cost first</h3><p className="rf-body">Before anything is built you see the estimate in credits. Nothing is hidden, and nothing runs until you say go.</p></div>
              <div><div className="rf-stage"><div className="rf-count" aria-label="Estimated credits"><small>est. credits</small></div><div className="rf-meter" aria-hidden="true"><i /></div><p className="rf-cap">An illustration. Real estimates vary by size.</p></div></div>
            </article>
            <article className="rf-step" style={I(2)}>
              <div><span className="rf-num" aria-hidden="true">03</span><h3>Watch it build, and repair itself</h3><p className="rf-body">When a build hits an error, WyberAi tries to repair it before you ever see it. You watch the files appear, then the live app.</p></div>
              <div><div className="rf-stage"><ul className="rf-log"><li style={K(0)}>Reading your description</li><li style={K(1)}>Writing the database tables</li><li style={K(2)}>Building the invoice list</li><li className="rf-fail" style={K(3)}>Error: a missing import in InvoiceList</li><li className="rf-fixed" style={K(4)}>Repaired, building again</li><li style={K(5)}>Live preview ready</li></ul><p className="rf-cap">An illustration of a typical small build.</p></div></div>
            </article>
            <article className="rf-step" style={I(3)}>
              <div><span className="rf-num" aria-hidden="true">04</span><h3>Secure it, then publish</h3><p className="rf-body">The Security button probes your app the way an attacker would and fixes what it finds. The SEO button writes the titles and sitemap and tells you what to do next.</p></div>
              <div><div className="rf-stage"><ul className="rf-scan"><li style={K(0)}><Tick />Database rules on every table</li><li style={K(1)}><Tick />No secret keys in the page</li><li style={K(2)}><Tick />Sign-in required where it should be</li><li style={K(3)}><Tick />Titles and descriptions in place</li></ul><p className="rf-cap">An illustration of the checks.</p></div></div>
            </article>
          </div>
        </section>

        <DeviceWall />

        <section className="rf-parts rf-wrap" aria-labelledby="rf-parts-h">
          <p className="rf-eyebrow">More than a builder</p>
          <h2 id="rf-parts-h" className="rf-sec-h">The parts nobody else has.</h2>
          <div className="rf-bento">
            <ReplaceTile />
            <AgencyTile />
            <ScanTile />
            <MarketTile />
            <EditorTile />
          </div>
        </section>

        {personal && <PricingStrip currency={personal.currency} />}

        <section className="rf-slab" aria-labelledby="rf-slab-h">
          <div className="rf-wrap">
            <p className="rf-eyebrow">Built to be trusted</p>
            <h2 id="rf-slab-h" className="rf-sec-h">Why people stay with it.</h2>
            <div className="rf-nums">
              <div><div className="rf-big" style={TO(30)} role="img" aria-label="30" /><p>free credits to start, no card</p></div>
              <div><div className="rf-big" style={TO(68)} role="img" aria-label="68" /><p>connectors to tools you already use</p></div>
              <div><div className="rf-big" style={TO(4)} role="img" aria-label="4" /><p>kinds of project: web, mobile, website, SaaS</p></div>
              <div><div className="rf-big" style={TO(1)} role="img" aria-label="1" /><p>click to push the code to your GitHub</p></div>
            </div>
          </div>
        </section>

        <section className="rf-faq rf-wrap" aria-labelledby="rf-faq-h">
          <div><p className="rf-eyebrow">FAQ</p><h2 id="rf-faq-h" className="rf-sec-h">Questions, answered.</h2></div>
          <div>{FAQ.map(([q, a], i) => <details key={q} name="rf-faq" open={i === 0}><summary>{q}</summary><p>{a}</p></details>)}</div>
        </section>
      </main>

      <RfFooter />
    </div>
  )
}
