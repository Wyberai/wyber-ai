import { DocsPage, DocSection, Steps, Step, Note } from '@/components/docs/DocsPage'
import Link from 'next/link'

export const metadata = {
  title: 'Claude & MCP — Docs',
  description: 'Connect WyberAi to Claude, Claude Code, or Cursor via our remote MCP server and build, iterate, and publish apps from your AI assistant.',
}

const codeStyle: React.CSSProperties = {
  display: 'block', padding: '12px 14px', borderRadius: 9, background: 'var(--app-surface)',
  border: '1px solid color-mix(in srgb, var(--app-text) 8%, transparent)', fontSize: 12.5, color: 'var(--app-accent)',
  fontFamily: 'monospace', whiteSpace: 'pre-wrap', wordBreak: 'break-all', lineHeight: 1.6,
}
const p: React.CSSProperties = { fontSize: 14, color: 'var(--app-text-2)', lineHeight: 1.7 }
const inlineCode: React.CSSProperties = { background: 'color-mix(in srgb, var(--app-text) 8%, transparent)', padding: '1px 5px', borderRadius: 4, fontSize: 12, fontFamily: 'monospace' }

const TOOLS = [
  { name: 'get_account', kind: 'Read-only', desc: 'Your remaining credits and plan.' },
  { name: 'list_projects', kind: 'Read-only', desc: 'List the projects in your workspace.' },
  { name: 'get_project_report', kind: 'Read-only', desc: 'Did the project get its 23 project files, what is its build score, and what do its launch checklist and security notes say. One call.' },
  { name: 'get_project', kind: 'Read-only', desc: 'Details of one project, including file count and published URL.' },
  { name: 'select_project_type', kind: 'Read-only', desc: 'Available project types (web app, mobile, website, SaaS).' },
  { name: 'get_palette_options', kind: 'Read-only', desc: 'Preview design directions for a build before running it.' },
  { name: 'get_build_cost', kind: 'Read-only', desc: 'Price a build before running it, with an upsell if credits are short.' },
  { name: 'list_files', kind: 'Read-only', desc: 'List the file paths in a project.' },
  { name: 'read_file', kind: 'Read-only', desc: 'Read the source of one file in a project.' },
  { name: 'get_message_status', kind: 'Read-only', desc: 'Poll a queued build: queued → processing → done | error.' },
  { name: 'get_project_knowledge', kind: 'Read-only', desc: 'Read a project’s persistent knowledge (brand, standards, patterns).' },
  { name: 'get_database_status', kind: 'Read-only', desc: 'Whether the project has a Supabase database connected.' },
  { name: 'list_versions', kind: 'Read-only', desc: 'List saved project versions.' },
  { name: 'list_snapshots', kind: 'Read-only', desc: 'List saved named checkpoints of a project.' },
  { name: 'search_domains', kind: 'Read-only', desc: 'Check availability and price for a custom domain.' },
  { name: 'export_code', kind: 'Read-only', desc: 'Get a ZIP download link for the project.' },
  { name: 'run_security_scan', kind: 'Read-only · security', desc: 'RLS attacker-view scan of the connected database — finds tables that leak data.' },
  { name: 'list_connectors', kind: 'Read-only', desc: 'Browse 250+ connectors (Gmail, Notion, Linear, Slack…) to wire in.' },
  { name: 'create_project', kind: 'Write', desc: 'Create a new project (react-vite, next, vue, or vanilla).' },
  { name: 'start_build', kind: 'Write · uses credits', desc: 'Queue a build or change. Runs asynchronously; can rewrite existing project files.' },
  { name: 'set_project_knowledge', kind: 'Write', desc: 'Set persistent knowledge the builder applies on every future build.' },
  { name: 'rename_project', kind: 'Write', desc: 'Rename a project.' },
  { name: 'duplicate_project', kind: 'Write', desc: 'Copy a project’s files into a new project.' },
  { name: 'restore_version', kind: 'Write', desc: 'Roll a project back to a saved version.' },
  { name: 'save_snapshot', kind: 'Write', desc: 'Save a named checkpoint of the current project state.' },
  { name: 'restore_snapshot', kind: 'Write · destructive', desc: 'Roll a project back to a saved checkpoint.' },
  { name: 'execute_sql', kind: 'Write · database', desc: 'Run SQL on the project’s connected Supabase (reads, writes, schema).' },
  { name: 'connect_supabase', kind: 'Write', desc: 'Connect your own Supabase project for real auth and data.' },
  { name: 'connect_wybercloud', kind: 'Write', desc: 'Connect WyberAi’s zero-setup hosted database.' },
  { name: 'delete_project', kind: 'Write · destructive', desc: 'Permanently delete a project. Cannot be undone.' },
  { name: 'publish_to_web', kind: 'Write · public', desc: 'Publish the project to a live public URL. Republishing replaces the live version.' },
  { name: 'buy_domain', kind: 'Write · public', desc: 'Buy and attach a custom domain (checkout link, payment required).' },
  { name: 'export_mobile_build', kind: 'Temporarily unavailable', desc: 'APK/IPA export — currently disabled while the build backend is reworked. No credits are charged if called.' },
  { name: 'push_to_github', kind: 'Write · public', desc: 'Push the project to a connected GitHub repo.' },
  { name: 'invite_collaborator', kind: 'Write', desc: 'Invite a teammate as an editor or viewer.' },
]

export default function Page() {
  return (
    <DocsPage
      section="Integrations"
      title="Connect WyberAi to Claude (MCP)"
      intro="WyberAi ships a remote MCP (Model Context Protocol) server. Connect it to Claude, Claude Code, Cursor, or any MCP client, and your assistant can create WyberAi projects, build and iterate on apps, and publish them to live URLs — using your account and your credits."
      requirements={[
        { label: 'A WyberAi account (free tier works — 30 credits included)' },
        { label: 'A WyberAi API key', note: 'created in Settings → API Keys' },
      ]}
    >
      <DocSection title="Server details">
        <p style={p}>
          Endpoint: <code style={inlineCode}>https://wyberai.com/api/mcp</code> · Transport: <strong>Streamable HTTP</strong> (stateless, no SSE session required) · Auth: your API key, sent as either an{' '}
          <code style={inlineCode}>x-api-key</code> header or <code style={inlineCode}>Authorization: Bearer</code> token. Keys look like <code style={inlineCode}>wyb_…</code> and are stored hashed — treat them like passwords and rotate them from Settings → API Keys anytime.
        </p>
      </DocSection>

      <DocSection title="Connect from Claude Code">
        <code style={codeStyle}>{`claude mcp add --transport http wyberai https://wyberai.com/api/mcp --header "x-api-key: wyb_YOUR_KEY"`}</code>
      </DocSection>

      <DocSection title="Connect from Claude.ai">
        <Steps>
          <Step n={1} title="Create an API key">
            <p style={p}>In WyberAi, open <strong>Settings → API Keys</strong> and create a key. Copy it — it is shown only once.</p>
          </Step>
          <Step n={2} title="Add a custom connector">
            <p style={p}>In Claude, go to <strong>Settings → Connectors → Add custom connector</strong>, enter <code style={inlineCode}>https://wyberai.com/api/mcp</code>, and supply your API key when asked for credentials.</p>
          </Step>
          <Step n={3} title="Build from chat">
            <p style={p}>Ask Claude to <em>"create a waitlist app on WyberAi and publish it"</em>. It will chain <code style={inlineCode}>create_project</code> → <code style={inlineCode}>start_build</code> → <code style={inlineCode}>get_message_status</code> → <code style={inlineCode}>publish_to_web</code>.</p>
          </Step>
        </Steps>
      </DocSection>

      <DocSection title="Available tools">
        <div style={{ border: '1px solid color-mix(in srgb, var(--app-text) 8%, transparent)', borderRadius: 10, overflow: 'hidden' }}>
          {TOOLS.map((t, i) => (
            <div key={t.name} style={{ display: 'flex', gap: 12, padding: '10px 14px', borderBottom: i < TOOLS.length - 1 ? '1px solid color-mix(in srgb, var(--app-text) 6%, transparent)' : 'none', alignItems: 'baseline', flexWrap: 'wrap' }}>
              <code style={{ ...inlineCode, color: 'var(--app-accent)', flexShrink: 0 }}>{t.name}</code>
              <span style={{ fontSize: 11, color: t.kind === 'Read-only' ? 'var(--app-ok)' : 'var(--app-warn)', fontWeight: 700, flexShrink: 0 }}>{t.kind}</span>
              <span style={{ fontSize: 13, color: 'var(--app-text-2)' }}>{t.desc}</span>
            </div>
          ))}
        </div>
      </DocSection>

      <DocSection title="Billing, limits & availability">
        <p style={p}>
          Builds queued via <code style={inlineCode}>start_build</code> consume credits from the connected WyberAi account at the same rates as building in the web editor (see{' '}
          <Link href="/docs/getting-started/how-credits-work" style={{ color: 'var(--app-accent)' }}>how credits work</Link>). Listing, reading, and status tools are free. Builds run asynchronously and typically finish in under two minutes. The service is available globally wherever WyberAi operates.
        </p>
      </DocSection>

      <DocSection title="Privacy & support">
        <p style={p}>
          The MCP server only accesses projects owned by the API key's account, and never reads your Claude conversation — it sees only the tool calls Claude makes. See our{' '}
          <Link href="/privacy" style={{ color: 'var(--app-accent)' }}>privacy policy</Link>. Questions or issues: <a href="mailto:hello@wyberai.com" style={{ color: 'var(--app-accent)' }}>hello@wyberai.com</a> or the in-app support chat.
        </p>
      </DocSection>

      <Note>Treat your API key like a password. A full-access key can build with your credits, publish and delete under your account. When you create a key you can make it read-only (it can look but not change) and give it an expiry, so choose read-only unless the agent needs to build. If a key leaks, revoke it from Settings → API Keys and it stops working on its next request. Claude.ai needs no key: it asks for your permission instead. For tools that do not speak MCP (ChatGPT custom actions, n8n, Zapier, scripts), the same keys work with a plain web API: list the tools at /api/v1/tools, run one at /api/v1/tools/TOOL_NAME, and import /api/v1/openapi.json.</Note>
    </DocsPage>
  )
}
