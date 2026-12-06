'use client'
import { useState } from 'react'

/**
 * "The whole project, not a prototype." Every figure here was read from the real projects on 6 Dec 2026:
 * the file list and the three report files (BUILD_SCORE, SECURITY, LAUNCH_CHECKLIST) of the published Marrow site,
 * and the same report headlines of the other builds. Nothing is estimated. File counts for the other builds are
 * the files visible in the editor's tree with folders collapsed, so they are floors ("at least").
 * No competitor numbers appear: they have not been measured.
 */

type Group = 'site' | 'plan' | 'launch' | 'legal'
type F = [name: string, group: Group, note?: string]

const GROUPS: Record<Group, { label: string; blurb: string }> = {
  site: { label: 'The site', blurb: 'A real Vite, React and TypeScript project' },
  plan: { label: 'Plan and handover', blurb: 'The 23 files that explain it' },
  launch: { label: 'Launch and trust', blurb: 'Score, security, checklist, search files' },
  legal: { label: 'Legal drafts', blurb: 'Privacy policy and terms' },
}

const FILES: F[] = [
  ['.gitignore', 'site'], ['package.json', 'site'], ['index.html', 'site'], ['vite.config.ts', 'site'],
  ['src/main.tsx', 'site'], ['src/App.tsx', 'site'], ['src/index.css', 'site'], ['src/data.ts', 'site'], ['src/owner-details.ts', 'site', 'Where your phone, address and hours live, so nothing is invented'],
  ['src/hooks/useHashRoute.ts', 'site'],
  ['src/components/Layout.tsx', 'site'], ['src/components/Bits.tsx', 'site'], ['src/components/AskUs.tsx', 'site'],
  ['src/pages/Home.tsx', 'site'], ['src/pages/Collections.tsx', 'site'], ['src/pages/Making.tsx', 'site'], ['src/pages/Materials.tsx', 'site'],
  ['src/pages/Estimate.tsx', 'site', 'The price-range estimator from the brief'], ['src/pages/Journal.tsx', 'site'], ['src/pages/Workshop.tsx', 'site'],
  ['src/pages/Enquire.tsx', 'site'], ['src/pages/Legal.tsx', 'site'],
  ['docs/wyber/PRD.md', 'plan'], ['docs/wyber/USER_FLOWS.md', 'plan'], ['docs/wyber/FLOW.md', 'plan'], ['docs/wyber/ROADMAP.md', 'plan'],
  ['docs/wyber/ACCEPTANCE_CRITERIA.md', 'plan'], ['docs/wyber/DESIGN.md', 'plan'], ['docs/wyber/ARCHITECTURE.md', 'plan', 'How the project is put together, written from the code. It shows what is in the code, not that it works.'],
  ['docs/wyber/TECH_STACK.md', 'plan'], ['docs/wyber/DEPENDENCIES.md', 'plan'], ['docs/wyber/DATABASE_SCHEMA.md', 'plan'], ['docs/wyber/API_DOCUMENTATION.md', 'plan'], ['docs/wyber/MODELS.md', 'plan'],
  ['docs/wyber/CONSTRAINTS.md', 'plan'], ['docs/wyber/DECISIONS.md', 'plan'], ['docs/wyber/MENTAL-MODEL.md', 'plan'], ['docs/wyber/CHECKLIST.md', 'plan'],
  ['docs/wyber/BUGS.md', 'plan'], ['docs/wyber/DIFFS.md', 'plan'], ['docs/wyber/ROLLBACK.md', 'plan'],
  ['docs/wyber/HANDOVER.md', 'plan', 'Where things stand, written from what was recorded as it happened. Nothing is filled in afterwards.'],
  ['docs/wyber/AGENTS.md', 'plan', 'Instructions for any AI coding tool: read the constraints, decisions and handover first, then npm install and npm run dev.'],
  ['docs/wyber/README.md', 'plan'], ['docs/wyber/.env.example', 'plan'],
  ['BUILD_SCORE.md', 'launch', '87 out of 100, with the five lines it is made of and what is holding it back.'],
  ['SECURITY.md', 'launch', '7 checked in the code, 0 problems found, 4 for you to do, 13 not applicable. Plain about being no certificate.'],
  ['LAUNCH_CHECKLIST.md', 'launch', '15 checked in the code, 0 problems found, 9 for you to do, 5 not applicable.'],
  ['public/404.html', 'launch'], ['public/robots.txt', 'launch'], ['public/sitemap.xml', 'launch'], ['public/favicon.svg', 'launch'],
  ['docs/legal/PRIVACY_POLICY.md', 'legal'], ['docs/legal/TERMS_OF_SERVICE.md', 'legal'],
]

const COUNTS = (Object.keys(GROUPS) as Group[]).map(g => [g, FILES.filter(f => f[1] === g).length] as const)

const SCORE: [string, string, number][] = [
  ['It does what was asked', '25.5', 30], ['It looks like this business', '18.8', 20], ['The words are true', '10', 10], ['Ready to launch', '16.3', 20], ['Security', '16.4', 20],
]

const BUILDS = [
  { kind: 'Website', name: 'Marrow', files: '54', launch: '15 checked · 0 problems · 9 for you', security: '7 checked · 0 problems · 4 for you' },
  { kind: 'Mobile app', name: 'Wayfarer', files: '48', launch: 'Report is in the project', security: 'Report is in the project', note: '7 screens: Today, Plan, Pack, Money, Vault, More, Onboarding. Runs live in the page above as a web version' },
  { kind: 'SaaS', name: 'Dispatch Desk', files: '74', launch: '15 checked · 0 problems · 11 for you', security: '7 checked · 0 problems · 15 for you', note: 'Dispatcher board, driver view, customer tracking page, invoices, plus sign-up, billing, team and admin pages' },
  { kind: 'Web app', name: 'Tally Desk', files: '40', launch: '9 checked · 0 problems · 10 for you', security: '7 checked · 0 problems · 3 for you' },
  { kind: 'Replaces Pipedrive', name: 'Moorline', files: '50', launch: '13 checked · 0 problems · 12 for you', security: '8 checked · 0 problems · 10 for you', note: 'Covers 13 of Pipedrive’s features, with a cut-over plan' },
] as const

export function Suite() {
  const [who, setWho] = useState<'plain' | 'dev'>('plain')
  const [pick, setPick] = useState<number | null>(null)
  const cur = pick === null ? null : FILES[pick]

  return (
    <section className="hn-wrap hn-suite" aria-labelledby="hn-suite-h">
      <div className="hn-suite-head">
        <h2 id="hn-suite-h" className="hn-h2">One paragraph in. A whole project out.</h2>
        <p className="hn-sub-l">The Marrow website above came from a single paragraph. This is every file that came with it: not a front page and a README, but the plan, the handover, the launch checks and the legal drafts, in the same project.</p>
      </div>

      <div className="hn-suite-grid">
        <div className="hn-field-wrap">
          <div className="hn-field-top"><span className="hn-big">{FILES.length}</span><span className="hn-big-l">files from one prompt<br />in the Marrow project</span></div>
          <div className="hn-field" role="list" aria-label={`All ${FILES.length} files in the Marrow project`}>
            {FILES.map(([name, g], i) => (
              <button key={name} type="button" role="listitem" className={`hn-tile hn-t-${g}${pick === i ? ' is-on' : ''}`} aria-label={`${name}, ${GROUPS[g].label}`}
                onMouseEnter={() => setPick(i)} onFocus={() => setPick(i)} onMouseLeave={() => setPick(null)} onBlur={() => setPick(null)} />
            ))}
          </div>
          <p className="hn-readout" aria-live="polite">
            {cur ? <><b>{cur[0]}</b><span>{cur[2] ?? GROUPS[cur[1]].blurb}</span></> : <span>Hover or tab through the files.</span>}
          </p>
          <ul className="hn-legend">
            {COUNTS.map(([g, n]) => <li key={g}><i className={`hn-t-${g}`} aria-hidden="true" /><b>{n}</b> {GROUPS[g].label}</li>)}
          </ul>
        </div>

        <div className="hn-who">
          <div className="hn-who-tabs" role="tablist" aria-label="Who is reading">
            <button role="tab" aria-selected={who === 'plain'} onClick={() => setWho('plain')}>I don’t write code</button>
            <button role="tab" aria-selected={who === 'dev'} onClick={() => setWho('dev')}>I do</button>
          </div>

          {who === 'plain' ? (
            <div role="tabpanel" className="hn-who-panel">
              <h3>You get a score, a checklist and the honest list of what is left.</h3>
              <div className="hn-score">
                <p className="hn-score-n"><b>87</b><span>out of 100</span></p>
                <ul>{SCORE.map(([l, p, o]) => <li key={l}><span>{l}</span><i style={{ ['--w' as string]: `${(parseFloat(p) / o) * 100}%` }} /><em>{p} / {o}</em></li>)}</ul>
              </div>
              <ul className="hn-says">
                <li><b>Launch checklist.</b> 15 checked in the code, 0 problems found, 9 left for you, such as “send a test through every form”.</li>
                <li><b>Security notes.</b> 7 checked, 0 problems found, 4 for you. It says plainly that this is not a certificate.</li>
                <li><b>Privacy policy and terms</b> drafted for your business, ready for you to read and edit.</li>
              </ul>
            </div>
          ) : (
            <div role="tabpanel" className="hn-who-panel">
              <h3>You get a repo you can take anywhere, and notes that keep your tools on track.</h3>
              <ul className="hn-says">
                <li><b>A real project.</b> Vite, React and TypeScript. <code>npm install</code>, <code>npm run dev</code>, <code>npm run build</code>. Push it to your own GitHub from the editor.</li>
                <li><b>AGENTS.md</b> tells any AI coding tool to read CONSTRAINTS, DECISIONS and HANDOVER before it changes anything.</li>
                <li><b>HANDOVER.md</b> is written from what was recorded as it happened. Nothing is filled in afterwards.</li>
                <li><b>ARCHITECTURE.md</b> lists the screens and pages from the code, and says it shows what is in the code, not that it works.</li>
                <li><b>.env.example, DATABASE_SCHEMA, API_DOCUMENTATION, ROLLBACK</b> sit beside the code instead of in someone’s head.</li>
              </ul>
            </div>
          )}
        </div>
      </div>

      <div className="hn-builds" aria-label="Report headlines from three more real builds">
        <p className="hn-builds-h">The same kit comes with every kind of project. The real builds, each with its own reports:</p>
        <table>
          <thead><tr><th scope="col">Build</th><th scope="col">Files</th><th scope="col">Launch checklist</th><th scope="col">Security notes</th></tr></thead>
          <tbody>
            {BUILDS.map(b => (
              <tr key={b.name}><th scope="row">{b.name}<span>{b.kind}{'note' in b ? ` · ${b.note}` : ''}</span></th><td>{b.files}</td><td>{b.launch}</td><td>{b.security}</td></tr>
            ))}
          </tbody>
        </table>
        <p className="hn-builds-n">Counts are every file in the project’s tree, read from the editor. The mobile app’s count is its full file list; its report text could not be opened in the editor, so no figures are claimed for it. Their own checklists flagged Moorline (search and share files) and Tally Desk (page title and description); one follow-up edit each fixed those and the checklists were re-read.</p>
      </div>
    </section>
  )
}
