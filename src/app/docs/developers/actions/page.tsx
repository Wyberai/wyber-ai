import { DocsPage, DocSection, Note } from '@/components/docs/DocsPage'
import { ACTIONS, GROUPS } from '@/lib/dev-actions/registry'

export const metadata = {
  title: 'Actions in Developer mode — Docs',
  description: 'One-click checks and drafts in Developer mode: attack your live app from the outside, find exposed secrets, check packages, test whether it can take a crowd, and write launch copy. What each one does, what it costs and what it does not check.',
}

const p = { fontSize: 14, color: 'rgba(255,255,255,0.7)', lineHeight: 1.7, margin: '0 0 10px' } as const
const li = { fontSize: 14, color: 'rgba(255,255,255,0.7)', lineHeight: 1.7, marginBottom: 6 } as const

export default function Page() {
  return (
    <DocsPage
      section="Developers"
      title="Actions in Developer mode"
      intro="Actions are one-click jobs in the editor's Actions panel, grouped by what you are trying to do. Each one tells you what it will do and what it costs before it runs. Nothing changes in your project unless you save the result."
    >
      <DocSection title="How they work">
        <ul style={{ paddingLeft: 20, margin: 0 }}>
          <li style={li}>Turn on Developer mode in Settings, or use the Developer mode button in the top bar. The Actions panel appears in the side panel.</li>
          <li style={li}>Pick an action, read what it does, and press Run. Credits are charged only after it has produced a result. If it fails, nothing is charged.</li>
          <li style={li}>You get a list of findings with what to do about each, what was checked and found fine, and what was not checked. You can save the report to <code>docs/wyber/reports/</code> in your project, add any files it wrote, or ask the AI to fix what it found.</li>
        </ul>
      </DocSection>

      {GROUPS.map(g => (
        <DocSection key={g.id} title={g.label}>
          <p style={p}>{g.blurb}</p>
          <ul style={{ paddingLeft: 20, margin: 0 }}>
            {ACTIONS.filter(a => a.group === g.id).map(a => (
              <li key={a.id} style={li}><strong>{a.label}</strong>, {a.credits} credits. {a.how}</li>
            ))}
          </ul>
        </DocSection>
      ))}

      <DocSection title="Attack my app, and what it never does">
        <p style={p}>It looks at your published address the way a stranger could, with a small number of ordinary requests. It never signs in, never guesses passwords, never sends heavy traffic and never runs against an address that is not the one WyberAi published for your project. Private and local addresses are refused.</p>
        <p style={p}>It does not test your database rules (use the row-level security scan), logic flaws such as one customer reading another's order, or anything behind a login. It is a quick outside look. It is not a penetration test and not a certificate.</p>
      </DocSection>

      <DocSection title="Can it take a crowd?">
        <p style={p}>Published apps are served by WyberAi from its own servers, and a page that many people open at once is loaded once and shared for a few seconds rather than once per visitor. What usually fails first is not the page but what it calls: a database with a connection limit, an AI model with a quota, an email service with a daily cap. This check reads your code for those weak points and, if the app is published, measures response time, size, compression and caching with five ordinary requests. It is not a load test, so it cannot tell you how many visitors at once.</p>
      </DocSection>

      <Note>The AI actions (tests, launch kit, sample data) use a model, so their results can differ each time. Read what they write before you use it, and run the generated tests yourself.</Note>
    </DocsPage>
  )
}
