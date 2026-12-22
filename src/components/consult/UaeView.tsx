import type { CSSProperties } from 'react'
import '@/styles/refresh.css'
import '@/styles/refresh-kit.css'
import '@/styles/uae.css'
import { ACTIVE_SKIN } from '@/ui/skin'
import { InkField } from '@/components/refresh/InkField'
import { RfFx } from '@/components/refresh/RfFx'
import { RfNav } from '@/components/refresh/RfNav'
import { RfFooter } from '@/components/refresh/RfFooter'
import { ScrollWords } from '@/components/refresh/ScrollWords'
import { ArrowChip } from '@/components/refresh/Arrow'
import { CalEmbed } from './CalEmbed'
import { CAL_LINK, FAQ, HOW, LEAVE_WITH, TIERS } from '@/app/consult/ConsultView'
import { aedApprox, UAE_BUILDS, UAE_FAQ_AFTER, UAE_HOURS, UAE_LEDE, uaeFacts, uaeFaqBefore } from '@/lib/uae-consult'

const THEME_JS = "(function(){try{var t=localStorage.getItem('wyber-sg-theme');if(t==='dark'){document.currentScript.parentElement.setAttribute('data-theme','dark')}}catch(x){}})()"
const I = (n: number) => ({ '--i': n } as CSSProperties)

/**
 * The UAE campaign page, in the homepage's design (.rf). One job: get a call booked, so the calendar sits in the first
 * section and the only button in the bar points at it. The promises and prices are the shared consult page's.
 */
export function UaeView({ calLink = CAL_LINK, hoursLive = false }: { calLink?: string; hoursLive?: boolean }) {
  return (
    <div className="rf rf-uae" data-theme="light" data-skin={ACTIVE_SKIN} suppressHydrationWarning>
      <script dangerouslySetInnerHTML={{ __html: THEME_JS }} />
      <a className="rf-skip" href="#rf-main">Skip to content</a>
      <RfFx />
      <InkField />
      <RfNav compact themeToggle cta={['Pick a time', '#book']} />

      <main id="rf-main">
        <section className="ua-hero rf-wrap" aria-labelledby="ua-h1">
          <div className="ua-pitch">
            <div>
              <p className="rf-eyebrow">Free · 30 minutes · Google Meet · UAE</p>
              <h1 id="ua-h1">Have an app idea? <em>Leave with a plan to build it.</em></h1>
            </div>
            <div className="ua-pitch-side">
              <p className="rf-lede">{UAE_LEDE}</p>
              <p className="rf-fine">No card. No sales script. No obligation.</p>
            </div>
          </div>
          <div className="ua-book" id="book">
            <div className="ua-book-h">
              <h2>Pick a time</h2>
              <p>{hoursLive ? `Open ${UAE_HOURS}. Times show in your own time zone.` : 'Times show in your own time zone.'}</p>
            </div>
            <CalEmbed base={calLink} title="Book your free WyberAi founder call" followTheme />
            <p className="ua-alt">Calendar not loading? <a href={calLink} target="_blank" rel="noopener noreferrer">Open it in a new tab</a>.</p>
          </div>
        </section>

        <section className="ua-sec rf-wrap" aria-labelledby="ua-facts-h">
          <p className="rf-eyebrow">For the UAE</p>
          <h2 id="ua-facts-h" className="rf-sec-h">Good to know before you book</h2>
          <div className="ua-grid ua-4">
            {uaeFacts(hoursLive).map(([t, d]) => <article className="ua-card" key={t}><h3>{t}</h3><p>{d}</p></article>)}
          </div>
        </section>

        <section className="ua-say rf-wrap" aria-label="What the call is for">
          <ScrollWords as="h2" text="A first idea is usually bigger than a first version needs to be. We cut it to the part that proves it works." />
        </section>

        <section className="rf-story rf-wrap" aria-labelledby="ua-how-h">
          <p className="rf-eyebrow">How the 30 minutes go</p>
          <h2 id="ua-how-h" className="rf-sec-h">Plain, and about your idea.</h2>
          <div className="rf-stack">
            {HOW.map(([t, d], i) => (
              <article className="rf-step" style={I(i)} key={t}>
                <div><span className="rf-num" aria-hidden="true">0{i + 1}</span><h3>{t}</h3><p className="rf-body">{d}</p></div>
                <div><div className="rf-stage ua-leave"><p className="rf-eyebrow">You leave with</p><h4>{LEAVE_WITH[i][0]}</h4><p>{LEAVE_WITH[i][1]}</p></div></div>
              </article>
            ))}
          </div>
        </section>

        <section className="ua-sec rf-wrap" aria-labelledby="ua-build-h">
          <p className="rf-eyebrow">What we build</p>
          <h2 id="ua-build-h" className="rf-sec-h">Big builds, not just trackers.</h2>
          <div className="ua-grid ua-4">
            {UAE_BUILDS.map(b => <article className="ua-card" key={b.title}><p className="rf-eyebrow">{b.kind}</p><h3>{b.title}</h3><p>{b.what}</p><p><b>Typically:</b> {b.parts}</p></article>)}
          </div>
        </section>

        <section className="ua-sec rf-wrap" aria-labelledby="ua-cost-h">
          <p className="rf-eyebrow">What it costs</p>
          <h2 id="ua-cost-h" className="rf-sec-h">Fixed price, fixed date.</h2>
          <p className="ua-sub">After the call you get a quote in US dollars for the scope we agreed. These are the three sizes, the same as on the pricing page, with an approximate dirham figure for reference.</p>
          <div className="ua-grid ua-3">
            {TIERS.map(t => (
              <article className="ua-card" key={t.name}>
                <p className="rf-eyebrow">{t.when}</p>
                <h3>{t.name}</h3>
                <p className="ua-price">{t.price} <span>{aedApprox(Number(t.price.replace(/\D/g, '')))}</span></p>
                <ul>{t.items.map(i => <li key={i}>{i}</li>)}</ul>
              </article>
            ))}
          </div>
        </section>

        <section className="rf-faq rf-wrap" aria-labelledby="ua-faq-h">
          <div><p className="rf-eyebrow">FAQ</p><h2 id="ua-faq-h" className="rf-sec-h">Before you ask.</h2></div>
          <div>{[...uaeFaqBefore(hoursLive), ...FAQ, ...UAE_FAQ_AFTER].map(([q, a]) => <details key={q} name="ua-faq"><summary>{q}</summary><p>{a}</p></details>)}</div>
        </section>

        <section className="ua-end rf-wrap" aria-labelledby="ua-end-h">
          <h2 id="ua-end-h" className="rf-sec-h">Bring the rough idea.</h2>
          <a className="rf-btn rf-lg" href="#book">Pick a time <ArrowChip /></a>
        </section>
      </main>

      <RfFooter cta={false} />
    </div>
  )
}
