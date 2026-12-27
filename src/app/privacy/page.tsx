'use client';
import { NavbarClient as Navbar } from '@/components/shared/NavbarClient';
import { Footer } from '@/components/shared/FooterClient';

export default function PrivacyPage() {
  const SECTIONS = [
    ['What we collect', 'We collect your email address for authentication, project files you create and save, usage data (credit consumption, generation counts), and billing information processed by Dodo Payments. We do not sell your data to third parties.'],
    ['How we use it', 'Your project files are stored to enable saving and loading projects. Your email is used for authentication and transactional emails. We never use your projects to train AI models without explicit consent.'],
    ['Memory', 'WyberAi can remember what you tell it, so you do not have to repeat yourself. From what you type while building and in our assistant, it saves short facts about you and your business (for example what you sell, your city, your language and how you like things done) and about each project, and it may look back at your own earlier messages. If you answer the sign-up questions, those answers are saved too. The facts relevant to a request are sent to our AI provider with it. It is instructed not to keep passwords, keys, payment details, health, religion, politics, or the names and contact details of your customers or staff. It can make mistakes, so check it: open a project, then Knowledge (called About my business in the simple view), then Memory, to read, correct, add or delete anything, or to switch memory off. Switching it off stops it learning and using memory; it does not delete what is saved until you delete it. Deleting your account deletes it.'],
    ['Voice', 'If you choose to answer by voice or to hear a question, your recording or the text is sent to our speech provider (OpenAI or ElevenLabs) to turn it into text or sound. We do not save the recording.'],
    ['Data storage', 'Project data is stored in Supabase (PostgreSQL, hosted on AWS). Files are encrypted at rest. We use row-level security so you can only access your own data.'],
    ['WyberCloud databases', 'If you provision a WyberCloud database, that database (the tables, rows, and any data your app writes to it) runs on a dedicated Google Cloud SQL (PostgreSQL) instance inside SignalPulse Technologies\' own Google Cloud project — not a third-party database vendor. Each customer gets an isolated instance with its own randomly generated password; connections are encrypted in transit. We do not read, query, or use the contents of your WyberCloud database ourselves, except: (a) to operate the feature (provisioning, connection health, backups if enabled), or (b) if you use the in-editor Query tool or MCP execute_sql tool yourself. Deleting a project deletes its WyberCloud database and all data on it — this is not recoverable once deleted.'],
    ['Your rights', 'You can export all your project code at any time. You can delete your account and all associated data directly in the mobile app (Account → Delete account), on the web at wyberai.com/delete-account, or by emailing hello@wyberai.com. Deletion is immediate; backups are purged within 30 days.'],
    ['Mobile app', 'Our iOS and Android apps collect the same data described above and sign you in with the same account. If you enable notifications, we store a device push token to deliver build and account alerts — you can turn this off anytime in your device settings. In-app purchases on mobile are processed by Apple or Google under their own terms; we receive only the confirmation needed to credit your account. The apps do not access your contacts, location, photos, or camera.'],
    ['Third-party services', 'We use Anthropic (AI generation), OpenAI (in-app image generation and speech), ElevenLabs (speech), Composio (the optional connector catalog), Supabase (database), Google Cloud (WyberCloud databases), Dodo Payments (billing), E2B (sandboxes), Vercel (deployment), Resend (email). Each has their own privacy policy.'],
    ['AI-generated content', 'WyberAi uses Claude (Anthropic) for code generation. Your prompts are sent to Anthropic for processing per their privacy policy. We do not share your code with other users.'],
    ['MCP connector & API access', 'You can connect WyberAi to MCP clients (e.g. Claude, Cursor) via our MCP server at wyberai.com/api/mcp, authorized with OAuth or a personal API key. When connected, the client can — on your instruction — create, read, build, and publish your projects and read your account credits, all scoped to your account. Requests you make in the client (prompts, file contents) are sent to WyberAi to carry out the action and processed as described above; we do not read your conversations in the client beyond the tool calls it sends us. You can revoke access anytime by deleting the API key or disconnecting the connector.'],
    ['Contact', 'For privacy questions: hello@wyberai.com · wyberai.com · SignalPulse Technologies, Wyoming, USA'],
  ];

  return (
    <div style={{ minHeight: '100vh', background: 'var(--bg)', fontFamily: 'var(--font-sans)' }}>
      <Navbar />
      <div style={{ maxWidth: 720, margin: '0 auto', padding: 'clamp(48px,8vw,80px) clamp(16px,4vw,40px)' }}>
        <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--sky)', letterSpacing: '0.12em', textTransform: 'uppercase', marginBottom: 12 }}>Legal</div>
        <h1 style={{ fontFamily: 'var(--font-display)', fontSize: 'clamp(32px,5vw,48px)', fontWeight: 700, letterSpacing: '-0.025em', color: 'var(--text)', margin: '0 0 8px' }}>Privacy Policy</h1>
        <p style={{ fontSize: 14, color: 'var(--text3)', marginBottom: 56 }}>Last updated: December 2026 · WyberAi · wyberai.com</p>
        {SECTIONS.map(([title, body]) => (
          <div key={title} style={{ marginBottom: 36, paddingBottom: 36, borderBottom: '1px solid var(--border)' }}>
            <h2 style={{ fontSize: 17, fontWeight: 700, letterSpacing: '-0.03em', color: 'var(--text)', margin: '0 0 10px' }}>{title}</h2>
            <p style={{ fontSize: 14, color: 'var(--text2)', lineHeight: 1.75, margin: 0 }}>{body}</p>
          </div>
        ))}
      </div>
      <Footer />
    </div>
  );
}
