import { PostShell } from '@/components/signal/PostShell'
import { getPost, postMetadata } from '@/lib/blog/meta'

const post = getPost('the-23-files-with-your-first-build')
export const metadata = postMetadata(post)

export default function Page() {
  return (
    <PostShell
      post={post}
      dek="A first build is more than a front page. It arrives with the documents a team would write by hand, and with reports that say plainly what was checked and what is left for you."
      cta={{
        title: 'See your own',
        body: 'Build one thing and open the Project guide. The files are written from your project.',
        href: '/signup',
        label: 'Start free',
        second: { href: '/docs/developers/project-files', label: 'Read the file list' },
      }}
    >
      <p>When people compare AI app builders, they usually compare the first screen. A handover is what decides whether anyone can keep working on it: a plain explanation, the decisions and the rules, and what is still missing. So every first build of a website, web app, SaaS or mobile app now comes with 23 project files, written from the project itself.</p>

      <h2>What the 23 are</h2>
      <p>They live in <code>docs/wyber/</code>. Sixteen are written from your requests and the decisions recorded as the project was built: README, PRD, DESIGN, USER_FLOWS, ACCEPTANCE_CRITERIA, CHECKLIST, ROADMAP, MENTAL-MODEL, CONSTRAINTS, AGENTS, DECISIONS, HANDOVER, BUGS, ROLLBACK, DIFFS and MODELS. Seven are read from the code: ARCHITECTURE, TECH_STACK, DATABASE_SCHEMA, API_DOCUMENTATION, DEPENDENCIES, FLOW and .env.example. Anything that was not recorded is marked as not written yet. Nothing is filled in afterwards.</p>
      <p>AGENTS.md tells any AI coding tool to read the constraints, decisions and handover before it changes anything, then to run <code>npm install</code> and <code>npm run dev</code>. That is the part that makes the next tool, or the next person, safer to let loose.</p>

      <h2>The reports, with a real build</h2>
      <p>On 6 December we read the files of a furniture-studio website we had built as a test. It had 54 files: 22 for the site, 23 project files, 7 for launch and 2 legal drafts.</p>
      <ul>
        <li><strong>BUILD_SCORE.md:</strong> 87 out of 100. It does what was asked, 25.5 of 30. It looks like this business, 18.8 of 20. The words are true, 10 of 10. Ready to launch, 16.3 of 20. Security, 16.4 of 20. It also lists what is holding the score back.</li>
        <li><strong>LAUNCH_CHECKLIST.md:</strong> 15 checked in the code, 0 problems found, 9 for you to do, 5 not applicable. The things for you are the kind only you can do, like sending a test through every form.</li>
        <li><strong>SECURITY.md:</strong> 7 checked in the code, 0 problems found, 4 for you to do, 13 not applicable. It says it is not a certificate.</li>
      </ul>

      <h2>When the checklist finds a problem</h2>
      <p>Not every build is clean, and the files do not pretend otherwise. A CRM we built flagged four problems: no robots.txt, no sitemap, a missing page title and description, and no share-preview tags. A web app flagged one, a missing page title and description. One follow-up edit fixed each, and the checklist was read again: the CRM then showed 13 checked and 0 problems. Seeing a problem listed in the file, and fixed in the next edit, is what the file is for.</p>

      <h2>What the checks cannot do</h2>
      <p>They read the code. They do not run the app, they do not test sign-in strength, and they do not know whether one customer can see another&apos;s data. That is why every report has a list headed &ldquo;for you to do&rdquo;. A passing score is a good sign that nothing obvious was missed. It is not a promise that the app is safe to launch.</p>

      <h2>Getting at them</h2>
      <p>Open the Project guide in the editor, download the project as a ZIP, or push it to GitHub: the files go with it. From Claude or Cursor, the MCP tool <code>get_project_report</code> returns which files exist, the score and the checklist counts in one call.</p>
    </PostShell>
  )
}
