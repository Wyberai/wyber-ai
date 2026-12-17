import { DocsPage, DocSection, ScreenshotPlaceholder } from '@/components/docs/DocsPage'
import Link from 'next/link'

export const metadata = { title: 'What is WyberAi? — Docs', description: "WyberAi is a plain-English product builder. Describe what you want to build and Wyber generates a working app — web, mobile, agent, or workflow — with…" }

export default function Page() {
  return (
    <DocsPage
      section="Getting Started"
      title="What is WyberAi?"
      intro="WyberAi is a plain-English product builder. Describe what you want to build and Wyber generates a working app — web, mobile, agent, or workflow — with no code required."
    >
      <DocSection title="The Wyber platform">
        <p style={{ fontSize: 14, color: 'var(--app-text-2)', lineHeight: 1.7, marginBottom: 16 }}>
          Web and mobile app building are live today. Four more capabilities are in early access and roll out over the coming weeks — all on one platform, one credit balance:
        </p>
        <ul style={{ margin: '0 0 16px', paddingLeft: 20, display: 'flex', flexDirection: 'column', gap: 8 }}>
          {[
            ['Web Apps', '/docs/web-apps/generating', 'Full-stack React apps with a Supabase backend, one-click Vercel deploy.'],
            ['Mobile Apps', '/docs/mobile-apps/generating', 'Expo React Native apps with a live in-browser preview and export to your phone.'],
            ['AI Agents', '/docs/ai-agents/building-in-plain-english', 'Early access — multi-step agents that connect to 250+ external tools via Composio OAuth.'],
            ['Workflows', '/docs/workflows/building', 'Early access — visual flow automations with triggers, AI steps, and action nodes.'],
            ['AI Employees', '/employees', 'Early access — hire from 100 roles; senior-specialist equivalents that run on a schedule and report back.'],
            ['GTM Engine', '/gtm', 'Early access — ICP-driven lead discovery, outreach sequences, and a visual campaign canvas.'],
          ].map(([name, href, desc]) => (
            <li key={href as string} style={{ fontSize: 14, color: 'var(--app-text-2)', lineHeight: 1.6 }}>
              <Link href={href as string} style={{ color: 'var(--app-accent)', fontWeight: 600, textDecoration: 'none' }}>{name}</Link>
              {' — '}{desc}
            </li>
          ))}
        </ul>

        <ScreenshotPlaceholder label="Dashboard overview — six pillars" />
      </DocSection>

      <DocSection title="How it works (in one sentence)">
        <p style={{ fontSize: 14, color: 'var(--app-text-2)', lineHeight: 1.7 }}>
          You type a prompt → Wyber calls WyberCode 1.0 to generate code → the code is built and previewed in real time → you iterate with follow-up prompts → you publish or export when done.
        </p>
      </DocSection>

      <DocSection title="What Wyber is not">
        <ul style={{ margin: 0, paddingLeft: 20, display: 'flex', flexDirection: 'column', gap: 6 }}>
          {[
            'A drag-and-drop no-code builder (Bubble, Webflow). Wyber generates real code you can export.',
            'A coding assistant (GitHub Copilot). Wyber builds complete running apps, not autocomplete.',
            'A templates library. Every output is generated fresh from your prompt.',
          ].map((item, i) => (
            <li key={i} style={{ fontSize: 14, color: 'var(--app-text-2)', lineHeight: 1.65 }}>{item}</li>
          ))}
        </ul>
      </DocSection>

      <div style={{ marginTop: 40, paddingTop: 24, borderTop: '1px solid color-mix(in srgb, var(--app-text) 6%, transparent)', display: 'flex', justifyContent: 'flex-end' }}>
        <Link href="/docs/getting-started/your-first-build" style={{ fontSize: 13, color: 'var(--app-accent)', textDecoration: 'none', fontWeight: 600, display: 'flex', alignItems: 'center', gap: 6 }}>
          Next: Your first build →
        </Link>
      </div>
    </DocsPage>
  )
}
