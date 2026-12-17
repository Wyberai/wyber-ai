'use client'
import Link from 'next/link'
import { useEffect, useRef, useState } from 'react'

import { ArrowChip } from './Arrow'
const Arrow = () => <ArrowChip />

/* ---- Replace your SaaS: pick a tool, see an honest build / bring / not-faked split (an illustration) ---- */
const TOOLS: Record<string, [string, 'build' | 'bring' | 'no'][]> = {
  Calendly: [['Booking page', 'build'], ['Email reminders', 'build'], ['Team round-robin', 'build'], ['Video links', 'bring'], ['Payments at booking', 'bring'], ['Calendar sync', 'bring']],
  Mailchimp: [['Subscriber list', 'build'], ['Signup forms', 'build'], ['Campaign editor', 'build'], ['Sending email', 'bring'], ['Deliverability', 'no'], ['Automations', 'build']],
  HubSpot: [['Contacts and companies', 'build'], ['Deal pipeline', 'build'], ['Follow-up tasks', 'build'], ['Email tracking', 'bring'], ['Marketing automation', 'no'], ['Reports', 'build']],
}
const LABEL = { build: 'we build', bring: 'you bring', no: 'not faked' } as const
export function ReplaceTile() {
  const [tool, setTool] = useState('Calendly')
  const rows = TOOLS[tool]
  const n = rows.filter(r => r[1] === 'build').length
  return (
    <article className="rf-tile rf-t-a rf-reveal">
      <div>
        <p className="rf-eyebrow">Replace your SaaS</p>
        <h3>Stop renting tools you barely use.</h3>
        <p>Pick the features of a tool you pay for. We show what we can build, what you must bring, and what we will not pretend to do. Then we build it.</p>
        <Link className="rf-go" href="/byos">See the full list of tools <Arrow /></Link>
      </div>
      <div className="rf-art rf-rep">
        <div className="rf-seg" role="tablist" aria-label="Tool to replace">{Object.keys(TOOLS).map(t => <button key={t} role="tab" aria-selected={tool === t} className={tool === t ? 'on' : ''} onClick={() => setTool(t)}>{t}</button>)}</div>
        <ul>{rows.map(([f, s]) => <li key={tool + f} className={`s-${s}`}><span>{f}</span><b>{LABEL[s]}</b></li>)}</ul>
        <p className="rf-mini"><b>{n}</b> of {rows.length} you can own outright. An illustration.</p>
      </div>
    </article>
  )
}

/* ---- Agency mode: the client job as four steps; click one, or let it walk ---- */
const STEPS: [string, string][] = [['Brief', 'The client fills in what they need. It becomes the first prompt.'], ['Private preview', 'A link only they can open, with your name and logo on it.'], ['Approval', 'They approve, or leave notes. Nothing goes live without a yes.'], ['Live on their domain', 'Their domain, your build, and the quote sent in one place.']]
export function AgencyTile() {
  const [i, setI] = useState(0)
  const [hover, setHover] = useState(false)
  useEffect(() => { if (hover) return; const t = setInterval(() => setI(x => (x + 1) % STEPS.length), 2600); return () => clearInterval(t) }, [hover])
  return (
    <article className="rf-tile rf-t-b rf-reveal" onPointerEnter={() => setHover(true)} onPointerLeave={() => setHover(false)}>
      <div>
        <p className="rf-eyebrow">Agency mode</p>
        <h3>The whole client job in one place.</h3>
        <ol className="rf-steps">{STEPS.map(([t], k) => <li key={t} className={k === i ? 'on' : k < i ? 'done' : ''}><button type="button" onClick={() => setI(k)}><i>{k + 1}</i>{t}</button></li>)}</ol>
        <p className="rf-stepnote" aria-live="polite">{STEPS[i][1]}</p>
      </div>
      <Link className="rf-go" href="/agencies">See how it works <Arrow /></Link>
    </article>
  )
}

/* ---- Security and SEO: what the two buttons in the editor do (not a free public scan) ---- */
export function ScanTile() {
  return (
    <article className="rf-tile rf-t-c rf-reveal">
      <div>
        <p className="rf-eyebrow">Inside every app</p>
        <h3>Security and SEO, one button each.</h3>
        <p><b>Security</b> probes your live app like an attacker would, open tables, exposed keys, missing sign-in, then fixes what it finds. <b>SEO</b> writes titles, descriptions, sitemap and structured data, then reads your Search Console report and tells you what to do next.</p>
      </div>
      <div className="rf-radar" aria-hidden="true"><i /><i /><i /><b /></div>
      <Link className="rf-go" href="/signup">Try it on your first app <Arrow /></Link>
    </article>
  )
}

/* ---- Marketplace: three real builds fanned like cards; hover spreads them ---- */
export function MarketTile() {
  return (
    <article className="rf-tile rf-t-d rf-reveal">
      <div>
        <p className="rf-eyebrow">Marketplace</p>
        <h3>Buy or sell ready-made apps.</h3>
        <p>Real apps built on WyberAi, priced by the seller. Every purchase drops a fully editable copy into your own account.</p>
      </div>
      <div className="rf-fan" aria-hidden="true">
        {[['Marrow', 'Website'], ['Moorline', 'CRM'], ['Tally Desk', 'Web app']].map(([n, k], i) => <div key={n} style={{ '--i': i } as React.CSSProperties}><b>{n}</b><span>{k}</span></div>)}
      </div>
      <Link className="rf-go" href="/marketplace">Browse the marketplace <Arrow /></Link>
    </article>
  )
}

/* ---- Editor: click anything in the preview and change it ---- */
export function EditorTile() {
  const [sel, setSel] = useState<'title' | 'price' | 'btn'>('title')
  const [txt, setTxt] = useState('Oak dining table')
  const [hue, setHue] = useState(0)
  const ref = useRef<HTMLDivElement>(null)
  const PALETTE = ['oklch(.5 .13 240)', 'oklch(.52 .14 150)', 'oklch(.58 .17 50)', 'oklch(.5 .18 320)']
  return (
    <article className="rf-tile rf-t-e rf-reveal">
      <div>
        <p className="rf-eyebrow">Inside the editor</p>
        <h3>Keeps going after the first build.</h3>
        <p>Click anything in the preview and change it. Version history, payments, 68 connectors, browser tests and an SEO audit are all in the editor.</p>
        <Link className="rf-go" href="/pricing">See what is included <Arrow /></Link>
      </div>
      <div className="rf-art rf-ed" ref={ref}>
        <div className="rf-card-prev">
          <span className={`pick${sel === 'title' ? ' on' : ''}`} onClick={() => setSel('title')} role="button" tabIndex={0} onKeyDown={e => e.key === 'Enter' && setSel('title')}><h4>{txt}</h4></span>
          <span className={`pick${sel === 'price' ? ' on' : ''}`} onClick={() => setSel('price')} role="button" tabIndex={0} onKeyDown={e => e.key === 'Enter' && setSel('price')}><p>From $1,240</p></span>
          <span className={`pick${sel === 'btn' ? ' on' : ''}`} onClick={() => setSel('btn')} role="button" tabIndex={0} onKeyDown={e => e.key === 'Enter' && setSel('btn')}><button type="button" tabIndex={-1} style={{ background: PALETTE[hue] }}>Enquire</button></span>
        </div>
        <div className="rf-insp">
          <span className="rf-mono-l">{sel === 'title' ? 'Edit text' : sel === 'price' ? 'Edit text' : 'Colour'}</span>
          {sel === 'btn'
            ? <span className="sw">{PALETTE.map((c, k) => <button key={c} type="button" aria-label={`Colour ${k + 1}`} className={hue === k ? 'on' : ''} style={{ background: c }} onClick={() => setHue(k)} />)}</span>
            : sel === 'title' ? <input value={txt} onChange={e => setTxt(e.target.value.slice(0, 28))} aria-label="Edit the title" /> : <em>Prices come from your data.</em>}
        </div>
      </div>
    </article>
  )
}
