import { DocsPage, DocSection, Note } from '@/components/docs/DocsPage'
import Link from 'next/link'
import { CUSTOM_DOMAIN_LIMIT, DATABASE_LIMIT, EXTRA_LIVE_SITE_CREDITS, LIVE_SITE_LIMIT } from '@/lib/plan-limits'
import { PLAN_FACTS } from '@/lib/plans'

export const metadata = {
  title: 'For developers — Docs',
  description: 'What Developer mode shows, what WyberAi builds with, how to bring your own AI key and model, how GitHub and Vercel work, and what it does not do yet.',
}

const p = { fontSize: 14, color: 'rgba(255,255,255,0.7)', lineHeight: 1.7, margin: '0 0 10px' } as const
const li = { fontSize: 14, color: 'rgba(255,255,255,0.7)', lineHeight: 1.7, marginBottom: 6 } as const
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
          Developer mode adds the code editor, the GitHub, Supabase, Database, Security, Connectors, Agent and Figma panels, and the Models &amp; Credits,
          API Keys, Secrets, Integrations and GitHub tabs in Settings.
        </p>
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
          <li style={li}>No automated tests or CI are set up, and the editor has no terminal. Download the project or push it to GitHub to run your own.</li>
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
          <li style={li}>Connect GitHub, then create a repository from the panel. Repositories WyberAi creates are private.</li>
          <li style={li}>Push sends your code as one commit. You can also push to a branch or send the change as a pull request.</li>
          <li style={li}>Get changes from GitHub shows what changed and brings it in after you tick it. A restore point is saved in History just before.</li>
          <li style={li}>Each push also sends 23 project documents under <code style={code}>docs/wyber</code>. They quote your requests and project knowledge, so check who can see the repository.</li>
          <li style={li}>After a push, Deploy to Vercel opens Vercel&apos;s own import page for your repository. It uses your own Vercel account and nothing is sent from WyberAi.</li>
        </ul>
      </DocSection>

      <DocSection title="Deploy into your own Vercel account">
        <p style={p}>
          In Settings, API Keys, <strong>Your own hosting</strong>, paste a Vercel access token (create one at vercel.com/account/tokens with a short expiry), press Check token,
          choose your personal account or a team, and save. Then <strong>Deploy to my Vercel account</strong> in a project&apos;s GitHub panel puts that project straight into your account.
        </p>
        <ul style={{ paddingLeft: 20, margin: 0 }}>
          <li style={li}>Nothing is hosted by WyberAi and nothing is charged. It does not count against your live-site limit.</li>
          <li style={li}>It builds the same files as our own deploy, and your saved settings (such as email or payment keys) go with it, so serverless functions in <code style={code}>api/</code> have their keys.</li>
          <li style={li}>A project with a secret key in its shipped code is refused, whoever&apos;s account it goes to.</li>
          <li style={li}>The token is stored encrypted and only its last four characters are shown. Remove it any time. Mobile apps are not deployed this way.</li>
          <li style={li}>Only Vercel works today. Netlify and Cloudflare Pages cannot build from uploaded source files, and deploying into your own AWS or Google Cloud account is not built.</li>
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
        <table style={{ borderCollapse: 'collapse', fontSize: 13, color: 'rgba(255,255,255,0.75)', width: '100%', maxWidth: 560 }}>
          <thead>
            <tr style={{ textAlign: 'left', color: 'rgba(255,255,255,0.9)' }}>
              <th style={{ padding: '6px 10px 6px 0' }}>Plan</th><th style={{ padding: '6px 10px' }}>Live sites</th><th style={{ padding: '6px 10px' }}>Custom domains</th><th style={{ padding: '6px 10px' }}>Databases</th>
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
        <Link href="/docs/web-apps/exporting-and-scaling" style={{ fontSize: 13, color: '#0EA5E9', textDecoration: 'none', fontWeight: 600 }}>Exporting &amp; self-hosting</Link>
        <Link href="/docs/integrations/claude-mcp" style={{ fontSize: 13, color: '#0EA5E9', textDecoration: 'none', fontWeight: 600 }}>Claude &amp; MCP →</Link>
      </div>
    </DocsPage>
  )
}
