import { DocsPage, DocSection, Steps, Step, Note } from '@/components/docs/DocsPage'
import Link from 'next/link'

export const metadata = { title: 'Bring Your Own Keys — Docs', description: 'Run builds and edits on your own account with an AI company, and spend no credits on them.' }

const text = { fontSize: 14, color: 'var(--app-text-2)', lineHeight: 1.7 }

export default function Page() {
  return (
    <DocsPage
      section="AI Agents"
      title="Bring your own keys"
      intro="Builds and edits normally use your WyberAi credits. If you would rather pay an AI company directly, add your own key and they take no credits here."
    >
      <DocSection title="Adding your key">
        <Steps>
          <Step n={1} title="Create a key with your provider">
            <p style={text}>Sign in to the AI company you want to use and create an API key there.</p>
          </Step>
          <Step n={2} title="Add it in WyberAi">
            <p style={text}>Turn on <strong>Developer mode</strong>, then open <strong>Settings → API Keys → Use your own AI</strong>. Choose the company, paste the key and press <strong>Check key</strong>. The key is encrypted before it is stored, and only its last four characters are shown again.</p>
          </Step>
          <Step n={3} title="Choose the model and save">
            <p style={text}>The list comes from your provider. Pictures are still made with our image service and still use credits. If your key runs out or is rejected, the build stops and says so.</p>
          </Step>
        </Steps>
      </DocSection>

      <Note>Your keys are stored encrypted and are never exposed in generated code or shared with other users.</Note>

      <div style={{ marginTop: 40, paddingTop: 24, borderTop: '1px solid color-mix(in srgb, var(--app-text) 6%, transparent)', display: 'flex', justifyContent: 'space-between' }}>
        <Link href="/docs/ai-agents/running-an-agent" style={{ fontSize: 13, color: 'var(--app-accent)', textDecoration: 'none', fontWeight: 600 }}>← Running an agent</Link>
        <Link href="/docs/workflows/building" style={{ fontSize: 13, color: 'var(--app-accent)', textDecoration: 'none', fontWeight: 600 }}>Next: Building a workflow →</Link>
      </div>
    </DocsPage>
  )
}
