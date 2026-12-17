import type { CSSProperties } from 'react'
import { JOURNEY_CHAPTERS } from '@/content/refresh/home'

const win = (a: number, b: number) => ({ '--a': a, '--b': b } as CSSProperties)
const ROWS: [string, string, string, string][] = [
  ['Hartwell & Co', '$4,200', 'Dec 02', 'overdue'],
  ['Northgate Coffee', '$860', 'Dec 09', 'unpaid'],
  ['Juniper Labs', '$12,500', 'Dec 14', 'unpaid'],
  ['Pelham Studio', '$1,150', 'Dec 18', 'paid'],
  ['Corbel Freight', '$3,780', 'Dec 21', 'unpaid'],
]
const CHECKS = ['Database rules on every table', 'No secret keys in the page', 'Sign-in required where it should be', 'Forms limited against abuse', 'Titles and descriptions in place']

/**
 * "Anatomy of a build": one pinned scene, one continuous camera. A real running app is lifted apart into its five layers
 * (screens, logic, data, access, security), a request is followed through them, an error is repaired, a scan sweeps the
 * security layer, and the layers fold back into one app. Every plane is real DOM (the screen is the live Tally Desk
 * build), laid out in CSS 3D and driven by one named scroll timeline, so it is crisp, selectable and costs no script.
 * Where scroll-driven animation is missing, or the visitor prefers reduced motion, the four-card story below takes over.
 * The code and the data on the planes are an illustration of a typical small build.
 */
export function Journey() {
  return (
    <section className="rf-j" aria-labelledby="rf-j-h" data-rf="journey">
      <h2 id="rf-j-h" className="rf-sr">Anatomy of a build</h2>
      <div className="rf-j-stick">
        <div className="rf-j-bg" aria-hidden="true" />
        <div className="rf-j-copy">
          {JOURNEY_CHAPTERS.map((c, i) => (
            <div key={i} className="rf-j-ch rf-win" style={win(c.a, c.b)}>
              <p className="rf-eyebrow">{c.k}</p>
              <h3>{c.h}</h3>
              <p>{c.p}</p>
            </div>
          ))}
        </div>

        <div className="rf-j-cam" aria-hidden="true">
          <div className="rf-j-scene">
            <div className="rf-beam rf-win" style={win(0.3, 0.5)} />
            <div className="rf-pkt rf-win" style={win(0.3, 0.5)} />

            <div className="rf-plane rf-l5" style={{ '--z': -340 } as CSSProperties}>
              <span className="rf-tag">Security</span>
              <div className="rf-pane-h"><b>Publish check</b><span>scanning…</span></div>
              <ul className="rf-checks">{CHECKS.map((c, i) => <li key={c} style={{ '--k': i } as CSSProperties}><svg viewBox="0 0 20 20"><path d="M4 10.5l4 4 8-9" /></svg>{c}</li>)}</ul>
              <div className="rf-sweep rf-win" style={win(0.7, 0.82)} />
              <div className="rf-verdict rf-win" style={win(0.79, 0.84)}>0 findings</div>
            </div>

            <div className="rf-plane rf-l4" style={{ '--z': -170 } as CSSProperties}>
              <span className="rf-tag">Access</span>
              <div className="rf-pane-h"><b>Who can see what</b><span>3 roles</span></div>
              <table className="rf-roles"><tbody>
                <tr><td>Owner</td><td>everything</td><td className="rf-y">●</td></tr>
                <tr><td>Team</td><td>own clients</td><td className="rf-y">●</td></tr>
                <tr><td>Client</td><td>own invoices</td><td className="rf-y">●</td></tr>
              </tbody></table>
              <p className="rf-mini">Sign-in: email code, Google or GitHub</p>
            </div>

            <div className="rf-plane rf-l3" style={{ '--z': 0 } as CSSProperties}>
              <span className="rf-tag">Data</span>
              <div className="rf-pane-h"><b>invoices</b><span className="rf-rls">RLS on</span></div>
              <table className="rf-grid"><thead><tr><th>client</th><th>amount</th><th>due</th><th>status</th></tr></thead>
                <tbody>{ROWS.map(([c, a, d, s], i) => (
                  <tr key={c} className={i === 1 ? 'rf-hit' : ''}><td>{c}</td><td>{a}</td><td>{d}</td><td>{i === 1 ? <><em className="rf-st-a rf-win" style={win(0.44, 0.48)}>unpaid</em><em className="rf-st-b rf-win" style={win(0.44, 0.48)}>paid</em></> : <em className={`rf-s-${s}`}>{s}</em>}</td></tr>
                ))}</tbody></table>
            </div>

            <div className="rf-plane rf-l2" style={{ '--z': 170 } as CSSProperties}>
              <span className="rf-tag">Logic</span>
              <div className="rf-pane-h"><b>invoices.ts</b><span className="rf-errchip rf-win" style={win(0.54, 0.67)}>build failed → repaired</span></div>
              <pre className="rf-code"><code>
<span className="c">{'// who owes me money\n'}</span><span className="k">export async function</span> unpaid(owner: <span className="t">string</span>) {'{\n'}
{'  '}<span className="k">const</span> {'{ data, error } ='} <span className="k">await</span> db{'\n'}
{'    .'}<span className="f">from</span>(<span className="s">&apos;invoices&apos;</span>){'\n'}
{'    .'}<span className="f">select</span>(<span className="s">&apos;client, amount, due&apos;</span>){'\n'}
{'    .'}<span className="f">eq</span>(<span className="s">&apos;owner&apos;</span>, owner){'\n'}
<span className="rf-line">{'    .'}<span className="f">eq</span>(<span className="s">&apos;</span><span className="rf-swap"><span className="rf-wrong rf-win" style={win(0.56, 0.64)}>state</span><span className="rf-right rf-win" style={win(0.56, 0.64)}>status</span></span><span className="s">&apos;</span>, <span className="s">&apos;unpaid&apos;</span>)<span className="rf-msg rf-win" style={win(0.54, 0.67)}>no column &quot;state&quot;</span>{'\n'}</span>
{'    .'}<span className="f">order</span>(<span className="s">&apos;due&apos;</span>){'\n'}
{'  '}<span className="k">if</span> (error) <span className="k">throw</span> error{'\n'}
{'  '}<span className="k">return</span> data{'\n'}
{'}'}
              </code></pre>
            </div>

            <div className="rf-plane rf-l1" style={{ '--z': 340 } as CSSProperties}>
              <span className="rf-tag">Screens</span>
              <div className="rf-bar"><i /><i /><i /><span>wyberai.com/app/freelancer-cash-cockpit</span></div>
              <div className="rf-screen" style={{ backgroundImage: 'url(/signal/posters/tally.jpg)' }}><iframe title="Tally Desk, a money cockpit for freelancers, running" src="/signal/live/tally.html" loading="lazy" tabIndex={-1} sandbox="allow-scripts allow-forms" /></div>
            </div>
          </div>
        </div>

        <ul className="rf-chips rf-own" aria-hidden="true">
          {['Push to your GitHub', 'Your own domain', 'Export the code'].map((t, i) => <li key={t} className="rf-win" style={win(0.86 + i * 0.03, 0.97)}>{t}</li>)}
        </ul>
        <ol className="rf-lbx" aria-hidden="true">{JOURNEY_CHAPTERS.map((c, i) => <li key={i}><i className="rf-win" style={win(c.a, c.b)} /></li>)}</ol>
        <div className="rf-rail" aria-hidden="true"><i /></div>
      </div>
    </section>
  )
}
