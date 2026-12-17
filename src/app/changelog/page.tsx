import { NavbarClient as Navbar } from '@/components/shared/NavbarClient';
import { Footer } from '@/components/shared/FooterClient';
import type { Metadata } from 'next';
export const metadata: Metadata = { title: 'WyberAi changelog: every feature and fix', description: 'Every feature, fix and improvement to WyberAi, logged as we ship. See what is new in the AI app builder, from builds to deploys and security.', alternates: { canonical: 'https://wyberai.com/changelog' } };
const RELEASES = [
  { date:'December 14, 2026', version:'v1.7', tag:'Developer mode: review, terminal, snapshots', color:'var(--app-accent)', items:[
    { type:'new', text:'Review what the AI changed — after a build, a bar shows how many files changed and how many lines were added and removed, with Review, Keep all and Undo all. Review shows each file as old lines against new, and you can keep or undo one file at a time. In the code editor, your own edits get View changes, Revert file and Revert all' },
    { type:'new', text:'Search every file, and lock files — a search box in the file list looks inside every file. Locking a file adds it to a "Never change these files" list the builder is told to follow, and the editor offers to put a file back if a build changes it anyway. It is an instruction and a check, not a permission system' },
    { type:'new', text:'A terminal in the editor — run npm and a fixed list of tools, one command at a time, in a separate short-lived machine that can reach only the package registries. What a command changes comes back through the review bar. A session lasts 15 minutes, with a daily allowance of 20 sessions and 200 commands' },
    { type:'new', text:'Problems in plain words — Insights lists what went wrong for your visitors in the last seven days, one sentence each, with a Fix it button' },
    { type:'new', text:'Data snapshots — for your own Supabase database: take a snapshot, preview and restore one (your data from just before is saved first), or turn on a daily snapshot. Up to 100,000 rows per table. An agent that runs a destructive SQL statement over MCP gets a snapshot taken first' },
    { type:'new', text:'GitHub branches — create and switch branches from the GitHub & hosting panel' },
    { type:'new', text:'Connect Vercel from the GitHub & hosting panel, then deploy a project into your own Vercel account with a token you control. Nothing is hosted or charged by WyberAi. A Netlify connection is there too; it sends the project as one static page and has not been tested end to end yet' },
    { type:'new', text:'Command line tool — one file for Node 18 or newer, wyberai.com/wyber.mjs. Pull a project to a folder, edit it on your computer, and push only the files you changed. A dry run shows what would be sent first, and it refuses a file that was changed in WyberAi after you pulled. Text files only' },
    { type:'new', text:'Personal data map — a new action, 40 credits. It reads your code for the personal data your app collects, the outside services that can see your visitors, and whether a privacy policy, a consent notice and a way to delete or export data exist. It is a map to work from, not legal advice' },
    { type:'improved', text:'The editor tab for GitHub is now called GitHub & hosting, with one section for deploying to your own account. Settings, Integrations now says that its connections are for your AI agents\' tools and that pushing code to GitHub is a separate sign-in' },
  ] },
  { date:'December 9, 2026', version:'v1.6', tag:'Prompt to business', color:'var(--app-accent)', items:[
    { type:'new', text:'Prompt to business — say what your business does and WyberAi builds the whole thing: sign-in, customer records, daily records and monthly bills, and payments, not only the screens' },
    { type:'new', text:'Customers, daily records and monthly bills worked out for you, for tiffin, milk, water jars and services like them' },
    { type:'new', text:'Take payments with your own Razorpay, Stripe or Dodo account, with subscriptions, numbered invoices and receipts' },
    { type:'new', text:'Sign-up and sign-in with your data in your own database, and a guide that tells you what to switch on. Team roles, a customer list and a client portal can be added from Developer mode' },
    { type:'new', text:'Connect Google Sheets, Gmail, HubSpot or Slack so form entries land where you already work' },
    { type:'improved', text:'Publish in one press, try changes on a private test link, and go back to an earlier version. Visitor counts without cookies, and an email when a visitor hits an error' },
  ] },
  { date:'December 7, 2026', version:'v1.5', tag:'Actions in Developer mode', color:'var(--app-accent)', items:[
    { type:'new', text:'Actions — a new panel in Developer mode with one-click checks and drafts, grouped as Security, Ship, Quality, Marketing and Data. Each shows what it does and its price before it runs, and a failed run costs nothing' },
    { type:'new', text:'Attack my app — looks at your published address from the outside: security headers, files that should not be public, keys inside the code every visitor downloads, cross-site rules, cookies and error pages. It never signs in and sends no heavy traffic. It is not a penetration test' },
    { type:'new', text:'Secrets sweep, dependency audit, and a sign-in and access review of your routes and pages' },
    { type:'new', text:'Can it take a crowd? — reads your code for what fails first under load and measures your live address with a few ordinary requests. It is not a load test' },
    { type:'new', text:'Environment doctor, running cost estimate, named restore points, accessibility, links and forms, and phone and tablet fit checks' },
    { type:'new', text:'AI drafts: tests with a CI workflow, a launch kit (Product Hunt, LinkedIn, X, press release draft) and realistic sample data. They are saved to your project only when you choose' },
    { type:'new', text:'Release notes — compares your project with its last saved version and drafts a dated CHANGELOG.md entry in plain words. Named restore points now also save to History, so they survive a refresh' },
    { type:'new', text:'MCP: two new tools, list_actions and run_action, so Claude, Cursor and Claude Code can run the same checks on your project. Same prices, charged only after a result, and a read-only key cannot run them. The server now has 37 tools' },
    { type:'improved', text:'Published apps that many people open at once are now loaded once and shared for a few seconds, so a popular app puts less load on the platform. A republish or an unpublish can take up to 10 seconds to reach every visitor' },
  ] },
  { date:'December 6, 2026', version:'v1.4', tag:'For developers and everyone', color:'var(--app-accent)', items:[
    { type:'new', text:'Developer mode — one switch in Settings. Off, you get the General view: plain screens, plain words. On, it adds the code editor, GitHub, databases, connected services, keys and the technology card. It only changes what is shown, not your projects, and your choice is saved to your account' },
    { type:'new', text:'23 project files in every first build — plan, flows, design, architecture, decisions, handover and more — plus a build score, security notes, a launch checklist, and privacy and terms drafts. They are written from what is in your project and say plainly what was checked and what is left for you' },
    { type:'new', text:'Two-way GitHub — push a project to a private repository and pull changes back, with the project files included' },
    { type:'new', text:'Use your own AI — save your own key and choose the model; app and website builds then cost 0 credits. Claude is fully tested. OpenAI, Gemini, DeepSeek, Mistral, xAI, Groq, OpenRouter, Amazon Bedrock and any OpenAI-compatible address are supported but still early' },
    { type:'new', text:'Phone apps on the web — publish a mobile app to its own address as an installable web app. Features that only exist on a phone, like the camera and push notifications, do nothing in a browser' },
    { type:'new', text:'Connect MCP servers to your projects; tools that are not marked read-only are hidden until you allow them' },
    { type:'new', text:'Memory — each project remembers decisions across chats, and personal rules apply to all your projects' },
    { type:'new', text:'Download a project as one HTML file, or as a ZIP with the project files' },
    { type:'improved', text:'The price range of a first build now shows next to the send button, before you spend anything' },
    { type:'improved', text:'Fixing a broken build is free, and so is updating a site that is already live' },
  ] },
  { date:'November 10, 2026', version:'v1.3', tag:'WyberCode 1.0', color:'var(--app-accent)', items:[
    { type:'new', text:'WyberCode 1.0 — our new coding engine now builds every app, with faster, more consistent output' },
    { type:'improved', text:'3x the credits on every paid plan at the same price: Spark 150, Starter 450, Builder 1,500, Pro 4,500 a month' },
    { type:'improved', text:'Top-up packs now give 120, 300 and 600 credits at the same prices' },
  ] },
  { date:'July 17, 2026', version:'v1.2', tag:'Security-first', color:'var(--app-accent)', items:[
    { type:'new', text:'Live RLS Trust Scan on every publish — probes your real database with the public anon key (an attacker\'s exact view); critical data leaks are flagged straight away' },
    { type:'new', text:'Security dashboard — per-project security status, scan history, and publish badges' },
    { type:'new', text:'Interactive mobile preview — React Native apps run live in an embedded Expo Snack, tap and scroll like a real device' },
    { type:'new', text:'Wyberman — in-editor help agent that answers questions about your project and the platform' },
    { type:'new', text:'Plan Mode direction cards — pick a product direction before the first build' },
    { type:'new', text:'WyberAi in Claude — connect via MCP and build projects from Claude Desktop or claude.ai' },
    { type:'new', text:'Community challenge gallery — publish your app to the gallery, community votes weekly' },
    { type:'improved', text:'Hero prompt box — typing an idea builds instantly (web or mobile via visible target toggle); the choice survives signup' },
    { type:'improved', text:'India pricing — INR plans from ₹499/mo with UPI' },
    { type:'improved', text:'ErrorBoundary + crash-guard injection in every generated app, expanded secret-pattern detection, rate limits on publish/deploy/export' },
    { type:'fixed', text:'Instant signup — no confirmation-email wait; magic-link sign-in delivers in seconds' },
  ]},
  { date:'July 10, 2026', version:'v1.1', tag:'Design engine', color:'var(--app-violet)', items:[
    { type:'new', text:'Wyber UI kit — 31 premium components injected into every build, with 30 curated palettes' },
    { type:'new', text:'Visual edits without AI — click any text or color in preview and change it directly, 0 credits' },
    { type:'new', text:'Themes panel — restyle your whole app in one click, 0 credits' },
    { type:'new', text:'Images panel — upload, generate, and swap images from the editor' },
    { type:'new', text:'Voice input — describe your app out loud, on web and mobile' },
    { type:'improved', text:'Smart model routing — the strongest AI model for builds, faster models for edits, chosen automatically' },
    { type:'improved', text:'Design seeds — every app gets a distinct visual identity, not the same AI-generated look' },
  ]},
  { date:'June 20, 2026', version:'v1.0', tag:'The AI Business Platform', color:'var(--app-ok)', items:[
    { type:'new', text:'Auto error fix — build errors detected and resolved automatically, 0 credits charged' },
    { type:'new', text:'Command palette (Cmd+K) — instant access to any page, template, or action' },
    { type:'new', text:'Persona onboarding — solo founder, team, agency, or enterprise' },
    { type:'new', text:'App gallery with ready-to-use web apps across 15+ industries' },
    { type:'new', text:'120 mobile templates — 12 categories from social to kids apps' },
    { type:'new', text:'100 workflow templates — AI-generated with full node configs' },
    { type:'new', text:'Svelte + Astro frameworks — added alongside React, Vue, Next.js' },
    { type:'new', text:'AI Employee browser control — web research, scraping, form filling' },
    { type:'new', text:'AI Employee voice output — TTS via ElevenLabs or OpenAI' },
    { type:'new', text:'AI Employee phone calls — outbound AI calls via Bland.ai' },
    { type:'new', text:'AI Employee Slack notifications — alert your team in real-time' },
    { type:'new', text:'Agent-to-agent delegation — employees delegate tasks by role' },
    { type:'new', text:'Role-specific knowledge bases — upload SOPs per employee' },
    { type:'new', text:'Sub-workflow + parallel nodes — modular, reusable flow components' },
    { type:'new', text:'GTM: Calendly meeting booking step in sequences' },
    { type:'new', text:'GTM: Website visitor de-anonymization via Clearbit' },
    { type:'new', text:'GTM: AI personalization — LinkedIn + company news per lead' },
    { type:'new', text:'GTM: Intent signals, waterfall enrichment, A/B testing, lead scoring' },
    { type:'new', text:'GTM: CRM sync (HubSpot + Salesforce), email warmup (Smartlead)' },
    { type:'new', text:'Mobile: camera, GPS, biometrics, RevenueCat in-app purchases' },
    { type:'new', text:'Confetti celebration on first successful build' },
    { type:'new', text:'Smart prompt suggestions — contextual chips in the editor' },
    { type:'improved', text:'Dodo Payments — fixed checkout + webhook for all 4 plans' },
    { type:'improved', text:'Team collaboration — invite co-founders to web app projects' },
    { type:'improved', text:'Agent persistent memory — remembers context across runs' },
    { type:'improved', text:'Flow run trace logs — per-node observability in the canvas' },
    { type:'improved', text:'All "pillar" references updated to "6 products" across the site' },
    { type:'fixed', text:'RLS audit — fixed AI Employee permission errors, auto-create profiles on signup' },
    { type:'fixed', text:'GTM sequence enrollments table — migration 020 fixed' },
  ]},
  { date:'May 28, 2026', version:'v0.9', tag:'Major release', color:'var(--app-accent)', items:[
    { type:'new', text:'MCP server — connect to Claude Desktop, Cursor at wyberai.com/api/mcp' },
    { type:'new', text:'Wyber API + API key management — build on top of WyberAi' },
    { type:'new', text:'35 app connectors — Airtable, Notion, HubSpot, Slack, Anthropic, ElevenLabs, BigQuery, Snowflake and 27 more' },
    { type:'new', text:'Draw on images — upload a screenshot, draw what to change, AI fixes exactly that area' },
    { type:'new', text:'Test / Live environments — promote builds to live without breaking production' },
    { type:'new', text:'Figma import — paste a URL, get a production React component' },
    { type:'new', text:'Project subdomains — one-click publish to wyberai.com/app/projectname' },
    { type:'new', text:'Image generation (DALL-E 3) — generate assets directly in the IDE' },
    { type:'new', text:'SEO + AI search audit — score, fix recommendations, AI crawler optimization' },
    { type:'new', text:'Voice input — mic button in chat (UI shipped; server-side transcription coming)' },
    { type:'improved', text:'ChatPanel — bubble UI, AI avatar, dot-pulse loading' },
    { type:'improved', text:'PreviewPanel — live indicator, glass overlay, premium empty state' },
    { type:'improved', text:'Design system — consistent tokens, skeleton loading, smooth transitions' },
  ]},
  { date:'May 23, 2026', version:'v0.8', tag:'IDE overhaul', color:'var(--app-violet)', items:[
    { type:'new', text:'Agent Mode — describe a full feature, Agent builds each step autonomously' },
    { type:'new', text:'Version history — auto-commit on every generation, restore any state' },
    { type:'new', text:'GitHub sync — push to any repo, branch management, commit history' },
    { type:'new', text:'Security scanner — scan for exposed keys, missing auth before deploy' },
    { type:'new', text:'Theme panel — 8 premium themes, dark/light mode per project' },
    { type:'new', text:'33 starter templates — dashboard, auth, landing page, CRM, and more' },
    { type:'improved', text:'Deploy to Vercel — one-click production deployment from the IDE' },
  ]},
  { date:'May 15, 2026', version:'v0.7', tag:'Launch', color:'var(--app-ok)', items:[
    { type:'new', text:'Public launch — WyberAi is live at wyberai.com' },
    { type:'new', text:'Core AI generation — React, Vue, Next.js, Vanilla JS from plain English' },
    { type:'new', text:'E2B sandbox — live preview of every generation' },
    { type:'new', text:'Free tier — 30 credits/month, no card required' },
    { type:'new', text:'Export as ZIP — download your full project anytime' },
    { type:'new', text:'AI error fixes always free' },
  ]},
];
const TS: Record<string, { bg:string; color:string; label:string }> = {
  new: { bg:'rgba(5,150,105,0.1)', color:'var(--app-ok)', label:'New' },
  improved: { bg:'rgba(14,165,233,0.1)', color:'var(--app-accent)', label:'Improved' },
  fixed: { bg:'rgba(245,158,11,0.1)', color:'var(--app-warn)', label:'Fixed' },
};
export default function ChangelogPage() {
  return (
    <div style={{ minHeight:'100vh', background:'var(--bg)', fontFamily:'var(--font-sans)' }}>
      <Navbar />
      <div className="wy-section">
        <div className="wy-sec-tag">Changelog</div>
        <h1 className="wy-h2">What's new in <em>WyberAi</em></h1>
        <p style={{ fontSize:15, color:'var(--text2)', maxWidth:480, lineHeight:1.75, marginBottom:52 }}>Every feature, improvement, and fix — logged as we ship.</p>
        <div style={{ display:'flex', flexDirection:'column', gap:12 }}>
          {RELEASES.map(r=>(
            <div key={r.version} className="wy-card" style={{ padding:'28px 32px' }}>
              <div style={{ display:'flex', alignItems:'center', gap:12, marginBottom:24 }}>
                <div style={{ display:'inline-flex', alignItems:'center', padding:'3px 12px', borderRadius:20, background:`color-mix(in srgb, ${r.color} 8%, transparent)`, border:`1px solid color-mix(in srgb, ${r.color} 19%, transparent)`, fontSize:11, fontWeight:700, color:r.color }}>{r.version} — {r.tag}</div>
                <span style={{ fontSize:12, color:'var(--text3)' }}>{r.date}</span>
              </div>
              <div style={{ display:'flex', flexDirection:'column', gap:8 }}>
                {r.items.map((item,i)=>{
                  const s=TS[item.type];
                  return (
                    <div key={i} style={{ display:'flex', gap:10, alignItems:'flex-start' }}>
                      <span style={{ fontSize: 11, padding:'2px 8px', borderRadius:20, background:s.bg, color:s.color, fontWeight:700, flexShrink:0, marginTop:2 }}>{s.label}</span>
                      <span style={{ fontSize:13, color:'var(--text2)', lineHeight:1.6 }}>{item.text}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </div>
      <Footer />
    </div>
  );
}
