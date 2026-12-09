import { DocsPage, DocSection, Note } from '@/components/docs/DocsPage'
import { PROJECT_FILE_NAMES, CODE_ONLY_FILES } from '@/lib/project-files/build'

export const metadata = {
  title: 'The 23 project files — Docs',
  description: 'Every first build of a website, web app, SaaS or mobile app comes with 23 project files, a build score, security notes, a launch checklist and privacy and terms drafts. What each group is and how to read them.',
}

const p = { fontSize: 14, color: 'rgba(255,255,255,0.7)', lineHeight: 1.7, margin: '0 0 10px' } as const
const li = { fontSize: 14, color: 'rgba(255,255,255,0.7)', lineHeight: 1.7, marginBottom: 6 } as const
const code = { background: 'rgba(255,255,255,0.08)', padding: '1px 5px', borderRadius: 4, fontSize: 12 } as const

export default function Page() {
  const fromCode = PROJECT_FILE_NAMES.filter(n => (CODE_ONLY_FILES as readonly string[]).includes(n))
  const fromYou = PROJECT_FILE_NAMES.filter(n => !(CODE_ONLY_FILES as readonly string[]).includes(n))
  return (
    <DocsPage
      section="Developers"
      title="The 23 project files"
      intro="Every first build comes with the documents a team would write by hand, plus honest reports on what was checked. This page lists them and says where each one comes from."
    >
      <DocSection title="What you get">
        <ul style={{ paddingLeft: 20, margin: 0 }}>
          <li style={li}><strong>23 project files</strong> in <code style={code}>docs/wyber/</code>, in every first build of a website, web app, SaaS or mobile app.</li>
          <li style={li}><code style={code}>BUILD_SCORE.md</code>: a score out of 100 with the five lines it is made of and what is holding it back.</li>
          <li style={li}><code style={code}>LAUNCH_CHECKLIST.md</code> and <code style={code}>SECURITY.md</code>: what was checked in the code, what was found, and what only you can do. Each opens with a count: checked, problems found, for you to do, not applicable.</li>
          <li style={li}>Privacy policy and terms drafts in <code style={code}>docs/legal/</code>, for you to read and edit.</li>
          <li style={li}>Search and launch files where they apply: <code style={code}>robots.txt</code>, <code style={code}>sitemap.xml</code>, a 404 page and a favicon.</li>
        </ul>
      </DocSection>

      <DocSection title="Written from your project">
        <p style={p}>These come from your requests, the plan and the decisions recorded as the project was built. Anything not recorded is left marked as not written yet. Nothing is filled in afterwards.</p>
        <p style={{ ...p, fontFamily: 'var(--font-mono, monospace)', fontSize: 12.5 }}>{fromYou.join('  ·  ')}</p>
      </DocSection>

      <DocSection title="Written from the code">
        <p style={p}>These are read from the files in your project. They say what is in the code. They do not prove that it works.</p>
        <p style={{ ...p, fontFamily: 'var(--font-mono, monospace)', fontSize: 12.5 }}>{fromCode.join('  ·  ')}</p>
      </DocSection>

      <DocSection title="Where to start">
        <ul style={{ paddingLeft: 20, margin: 0 }}>
          <li style={li}><code style={code}>MENTAL-MODEL.md</code> explains the project in plain words. <code style={code}>HANDOVER.md</code> says where things stand.</li>
          <li style={li}><code style={code}>AGENTS.md</code> tells any AI coding tool to read <code style={code}>CONSTRAINTS.md</code>, <code style={code}>DECISIONS.md</code> and <code style={code}>HANDOVER.md</code> before it changes anything, then to run <code style={code}>npm install</code> and <code style={code}>npm run dev</code>.</li>
          <li style={li}>In the editor, the Project guide shows them. Download the project as a ZIP, or push it to GitHub: the files go with it.</li>
          <li style={li}>From Claude or Cursor, the MCP tool <code style={code}>get_project_report</code> returns which files exist, the score and the checklist counts in one call.</li>
        </ul>
      </DocSection>

      <Note>The checks read the code only. They are not a security certificate and they do not run your app. Send a test through every form and click every link before you share the address.</Note>
    </DocsPage>
  )
}
