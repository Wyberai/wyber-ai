import { DocsPage, DocSection, Note } from '@/components/docs/DocsPage'
import Link from 'next/link'
import { CUSTOM_DOMAIN_LIMIT, DATABASE_LIMIT, EXTRA_LIVE_SITE_CREDITS, LIVE_SITE_LIMIT } from '@/lib/plan-limits'
import { PLAN_FACTS } from '@/lib/plans'
import { LIMITS as SANDBOX, NETWORK_ALLOW, PROGRAMS } from '@/lib/sandbox/policy'
import { TESTS_AND_TERMINAL } from '@/lib/tech-facts'

export const metadata = {
  title: 'For developers — Docs',
  description: 'What Developer mode shows, what WyberAi builds with, how to bring your own AI key and model, how to review what the AI changed, the terminal, data snapshots, how GitHub and Vercel work, and what it does not do yet.',
}

const p = { fontSize: 14, color: 'var(--app-text-2)', lineHeight: 1.7, margin: '0 0 10px' } as const
const li = { fontSize: 14, color: 'var(--app-text-2)', lineHeight: 1.7, marginBottom: 6 } as const
const code = { background: 'rgba(255,255,255,0.08)', padding: '1px 5px', borderRadius: 4, fontSize: 12 } as const

export default function Page() {
  return (
    <DocsPage
      section="Developers"
      title="For developers"
      intro="Developer mode adds the code, GitHub, database and security tools. This page says plainly what they do, what WyberAi builds with, and what it does not do yet."
    >
      <DocSection title="Turn it on">
        <p style={p}>
          Settings has a choice between the General view and Developer mode. It only changes what is shown: it changes no project and is not a permission.
          Developer mode adds the code editor, a terminal under the code editor, the GitHub &amp; hosting, Supabase, Database, Security, Connectors, Agent and Figma panels, and the Models &amp; Credits,
          API Keys, Secrets, Integrations and GitHub tabs in Settings.
        </p>
      </DocSection>

      <DocSection title="Review what the AI changed">
        <ul style={{ paddingLeft: 20, margin: 0 }}>
          <li style={li}>After an AI build, a bar at the bottom of the preview shows how many files changed and how many lines were added and removed, with Review, Keep all and Undo all.</li>
          <li style={li}>Review shows each changed file as old lines against new lines. Keep or undo one file at a time. Tick Open after every build to see the review without pressing anything.</li>
          <li style={li}>Your own edits get the same treatment in the code editor: View changes compares with the last saved version, and Revert file or Revert all puts it back. If the preview shows an error, saving asks first and offers Save anyway.</li>
        </ul>
      </DocSection>

      <DocSection title="Search every file, and lock files">
        <ul style={{ paddingLeft: 20, margin: 0 }}>
          <li style={li}>The file list has a search box that looks inside every file and shows the matching lines.</li>
          <li style={li}>The lock button on a file adds it to a &ldquo;Never change these files&rdquo; list in your project knowledge. The builder is told to follow that list.</li>
          <li style={li}>The editor also watches each build. If a locked file was changed anyway, it says so and offers to put the file back.</li>
          <li style={li}>A lock is an instruction to the builder and a check on its result. It is not a permission system, so keep reading the review bar.</li>
        </ul>
      </DocSection>

      <DocSection title="The terminal">
        <p style={p}>Under the code editor, in Developer mode. It runs in a separate, short-lived machine that starts when you press Start terminal, and it is limited on purpose.</p>
        <ul style={{ paddingLeft: 20, margin: 0 }}>
          <li style={li}>One command at a time, from a fixed list: <code style={code}>{PROGRAMS.join(' ')}</code>. There is no shell, so no pipes, chaining or redirects. Put those in an npm script.</li>
          <li style={li}>It can reach only the package registries ({NETWORK_ALLOW.join(' and ')}). Your project&apos;s secrets are not available to it.</li>
          <li style={li}>A session lasts {SANDBOX.sandboxMs / 60000} minutes and one command can run for up to {SANDBOX.commandMs / 60000} minutes. The daily allowance is 20 sessions and 200 commands.</li>
          <li style={li}>Changes do not go straight into your project. Up to {SANDBOX.files} changed files, each under {SANDBOX.fileBytes / 1000} KB, come back through the same review bar so you can keep or undo them. Package folders, build output, caches, <code style={code}>.env</code> files and pictures are left out.</li>
        </ul>
      </DocSection>

      <DocSection title="Problems and data snapshots">
        <ul style={{ paddingLeft: 20, margin: 0 }}>
          <li style={li}>Insights shows a Problems list for the last seven days: what went wrong for your visitors in one sentence, a Fix it button and the details. The first new error of the day also emails you unless you turned those emails off.</li>
          <li style={li}>If the project uses its own Supabase database, the Supabase panel has Data snapshots: Take a snapshot, restore one (you see what will change first, and your data from just before is saved as a new snapshot), delete one, or turn on a daily snapshot.</li>
          <li style={li}>A snapshot holds the rows of your tables, up to 100,000 rows per table and about 30 million characters in total. It does not replace Supabase&apos;s own point-in-time recovery; the panel tells you whether your plan has it.</li>
          <li style={li}>An agent connected over MCP that runs a destructive SQL statement gets a snapshot taken first.</li>
        </ul>
      </DocSection>

      <DocSection title="What it builds with">
        <ul style={{ paddingLeft: 20, margin: 0 }}>
          <li style={li}>Web apps, websites and SaaS: React 18 with Vite, TypeScript and Tailwind CSS.</li>
          <li style={li}>Mobile apps: React Native with Expo and TypeScript.</li>
          <li style={li}>A website can also be downloaded as a WordPress theme or a Vue project, an app built from our templates as a Vue project, and a phone app built from our templates as a Flutter project.</li>
          <li style={li}>Not available yet: a project written in plain HTML, CSS and JavaScript, and native Swift or Kotlin.</li>
          <li style={li}>You can download a web project as a ZIP, as a Next.js (TypeScript) project, or as one HTML file that opens in any browser (it loads React and Tailwind from a CDN, so it needs an internet connection), or push it to GitHub.</li>
        </ul>
        <p style={{ ...p, marginTop: 10 }}>
          The Technology card in the Knowledge panel shows the same facts for each project.
        </p>
      </DocSection>

      <DocSection title="What it does not do yet">
        <ul style={{ paddingLeft: 20, margin: 0 }}>
          <li style={li}>A standard build has no server code of its own and keeps its data in the browser until you connect Supabase or WyberCloud. A build that needs an outside service (email, SMS, payments, an AI model) also gets serverless functions in the <code style={code}>api/</code> folder. They use your own keys, entered in the Go-live checklist, and run once the project is deployed to your own Vercel account, not in the editor preview.</li>
          <li style={li}>{TESTS_AND_TERMINAL}</li>
          <li style={li}>The AI&apos;s changes are applied as it builds and you review them afterwards. You cannot hold a build back and approve it first. Plan Mode does let you approve the plan before anything is built.</li>
          <li style={li}>The terminal reaches only the package registries and cannot run a command that needs a shell. It is not a full computer.</li>
          <li style={li}>No live editing together in the same file.</li>
          <li style={li}>
            Packages: list them in <code style={code}>package.json</code> and import them. The live preview loads packages from a public CDN (esm.sh), so one that needs Node-only features may not run in the preview but can still work after you download the project.
          </li>
        </ul>
      </DocSection>

      <DocSection title="Bring your own AI key">
        <p style={p}>
          In Settings, API Keys, choose <strong>Use your own AI</strong>. Pick the company (Claude, OpenAI, Google Gemini, DeepSeek, Mistral, xAI, Groq, OpenRouter,
          Amazon Bedrock, or any public OpenAI-compatible address), paste your key, press Check key, then choose the model from the list the company returns.
        </p>
        <ul style={{ paddingLeft: 20, margin: 0 }}>
          <li style={li}>Builds and edits then run on your account with that company and take no credits here. You pay them directly.</li>
          <li style={li}>Pictures are still made with our image service and still use credits.</li>
          <li style={li}>If your key is rejected, your balance runs out, or the model is wrong, the build stops and says what your provider said. We never switch to our own key.</li>
          <li style={li}>Your key is stored encrypted and only its last four characters are ever shown. Use Change model to switch models without pasting the key again.</li>
          <li style={li}>Models from other companies can build less reliably than Claude through this pipeline, so check the result.</li>
        </ul>
      </DocSection>

      <DocSection title="GitHub">
        <ul style={{ paddingLeft: 20, margin: 0 }}>
          <li style={li}>Connect GitHub, then create a repository from the GitHub &amp; hosting panel. Repositories WyberAi creates are private.</li>
          <li style={li}>Push sends your code as one commit. You can also push to a branch, create a new branch, or send the change as a pull request.</li>
          <li style={li}>Get changes from GitHub shows what changed and brings it in after you tick it. A restore point is saved in History just before.</li>
          <li style={li}>Each push also sends 23 project documents under <code style={code}>docs/wyber</code>. They quote your requests and project knowledge, so check who can see the repository.</li>
          <li style={li}>After the first push, Connect Vercel to this repository opens Vercel&apos;s own import page for your repository. It uses your own Vercel account and nothing is sent from WyberAi.</li>
        </ul>
      </DocSection>

      <DocSection title="Deploy into your own Vercel account">
        <p style={p}>
          Create a Vercel access token at vercel.com/account/tokens with a short expiry. In a project&apos;s GitHub &amp; hosting panel press <strong>Connect Vercel</strong>, paste the token and press <strong>Check and connect</strong>;
          Vercel confirms whose account it is. Add a team id only if you want to deploy to a team instead of your personal account. <strong>Settings, API Keys, Your own hosting</strong> does the same. Then <strong>Deploy to my Vercel account</strong> puts that project straight into your account, and <strong>Disconnect</strong> removes the token.
        </p>
        <ul style={{ paddingLeft: 20, margin: 0 }}>
          <li style={li}>Nothing is hosted by WyberAi and nothing is charged. It does not count against your live-site limit.</li>
          <li style={li}>It builds the same files as our own deploy, and your saved settings (such as email or payment keys) go with it, so serverless functions in <code style={code}>api/</code> have their keys.</li>
          <li style={li}>A project with a secret key in its shipped code is refused, whoever&apos;s account it goes to.</li>
          <li style={li}>The token is stored encrypted and only its last four characters are shown. Remove it any time. Mobile apps are not deployed this way.</li>
          <li style={li}>Vercel is the full deploy and the one we have tested end to end. Netlify can also receive the project as one static page, the same page the preview shows; we have not yet tested that end to end. Cloudflare Pages cannot build from uploaded source files, and deploying into your own AWS or Google Cloud account is not built.</li>
        </ul>
      </DocSection>

      <DocSection title="Command line tool">
        <p style={p}>One file you download and run with Node 18 or newer, with no packages to install. It lets you pull a project to a folder, edit it in your own editor, and push the changes back.</p>
        <ul style={{ paddingLeft: 20, margin: 0 }}>
          <li style={li}>Download it from <a href="/wyber.mjs" style={{ color: 'var(--app-accent)' }}>wyberai.com/wyber.mjs</a>.</li>
          <li style={li}>Make a key in Settings, API Keys. A read-only key is enough for <code style={code}>projects</code>, <code style={code}>files</code>, <code style={code}>pull</code> and <code style={code}>tools</code>; <code style={code}>push</code> needs a full-access key. Give it an expiry you can renew, and revoke it when you are done.</li>
          <li style={li}>Set the key in your terminal session, not in a file. In PowerShell: <code style={code}>$env:WYBER_API_KEY = &quot;your key&quot;</code>. On macOS and Linux: <code style={code}>export WYBER_API_KEY=your-key</code>. The tool sends it only to WyberAi.</li>
          <li style={li}><code style={code}>node wyber.mjs projects</code> lists your projects with their ids.</li>
          <li style={li}><code style={code}>node wyber.mjs pull &lt;project-id&gt; &lt;folder&gt;</code> saves every file into the folder, plus a <code style={code}>.wyber.json</code> that remembers the project and a fingerprint of each file.</li>
          <li style={li}><code style={code}>node wyber.mjs push &lt;folder&gt; --dry</code> lists the files you changed without sending anything. Without <code style={code}>--dry</code> it sends only those files. A second push straight after sends nothing.</li>
          <li style={li}><code style={code}>node wyber.mjs dev &lt;folder&gt;</code> pushes each save until you press Ctrl+C. <code style={code}>tools</code> and <code style={code}>call</code> run any tool your key may use.</li>
          <li style={li}>It refuses to overwrite a file that was changed in WyberAi after your pull. Deleting a file on your computer is not pushed. Files named <code style={code}>.env</code>, and the <code style={code}>.git</code> and <code style={code}>node_modules</code> folders, are never sent.</li>
          <li style={li}>It reads and sends files as text, so use it for code and documents, not pictures.</li>
        </ul>
      </DocSection>

      <DocSection title="Secrets, scans and importing">
        <ul style={{ paddingLeft: 20, margin: 0 }}>
          <li style={li}>Settings, Secrets stores values encrypted and shows only a masked preview. A short secret shows nothing at all.</li>
          <li style={li}>The Security panel has a dependency scan, a database scan (once Supabase is connected) and a technical and trust scan. They read your code and report real findings.</li>
          <li style={li}>An export or push is refused if a live key such as a Stripe secret is found in the code. Move it into an environment variable first.</li>
          <li style={li}>Import a ZIP, a GitHub address or a project file. You see a report first and nothing is created until you confirm.</li>
        </ul>
      </DocSection>

      <DocSection title="Limits by plan">
        <p style={p}>
          Updating a site that is already live is always free. Putting one more site live than your plan includes costs {EXTRA_LIVE_SITE_CREDITS} credits, once, and you are asked
          before anything is charged. Custom domains have a fixed number per plan. WyberCloud databases are free for 2 years, a fixed number per plan, and only a limited number can exist in total, so if they are all taken you can connect your own Supabase account instead.
        </p>
        <table style={{ borderCollapse: 'collapse', fontSize: 13, color: 'var(--app-text-2)', width: '100%', maxWidth: 560 }}>
          <thead>
            <tr style={{ textAlign: 'left', color: 'var(--app-on-solid)' }}>
              <th style={{ padding: '6px 10px 6px 0', color: 'var(--app-text)' }}>Plan</th><th style={{ padding: '6px 10px', color: 'var(--app-text)' }}>Live sites</th><th style={{ padding: '6px 10px', color: 'var(--app-text)' }}>Custom domains</th><th style={{ padding: '6px 10px', color: 'var(--app-text)' }}>Databases</th>
            </tr>
          </thead>
          <tbody>
            {(['free', 'spark', 'starter', 'builder', 'pro'] as const).map(id => (
              <tr key={id} style={{ borderTop: '1px solid rgba(255,255,255,0.08)' }}>
                <td style={{ padding: '6px 10px 6px 0' }}>{PLAN_FACTS[id].name}</td>
                <td style={{ padding: '6px 10px' }}>{LIVE_SITE_LIMIT[id]}</td>
                <td style={{ padding: '6px 10px' }}>{CUSTOM_DOMAIN_LIMIT[id]}</td>
                <td style={{ padding: '6px 10px' }}>{DATABASE_LIMIT[id]}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p style={{ ...p, marginTop: 10 }}>
          On your own AI key, builds take no credits. Connecting your own Supabase account is allowed on every plan.
        </p>
      </DocSection>

      <Note>
        Something missing that you need, such as another framework? Say so in the Feedback panel. It is how we decide what to build next.
      </Note>

      <div style={{ marginTop: 40, paddingTop: 24, borderTop: '1px solid rgba(255,255,255,0.06)', display: 'flex', justifyContent: 'space-between' }}>
        <Link href="/docs/web-apps/exporting-and-scaling" style={{ fontSize: 13, color: 'var(--app-accent)', textDecoration: 'none', fontWeight: 600 }}>Exporting &amp; self-hosting</Link>
        <Link href="/docs/integrations/claude-mcp" style={{ fontSize: 13, color: 'var(--app-accent)', textDecoration: 'none', fontWeight: 600 }}>Claude &amp; MCP →</Link>
      </div>
    </DocsPage>
  )
}
