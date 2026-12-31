// What has been checked about one app, for whoever the owner gave this address to. Shows results only, never details.
import { notFound } from 'next/navigation'
import { createServiceClient } from '@/lib/supabase/server'
import { scanForExposedSecrets } from '@/lib/security-scan'
import { projectFromTrustToken, trustChecks } from '@/lib/trust-link'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Safety checks', robots: { index: false, follow: false } }

const MARK = { passed: 'Passed', attention: 'Needs attention', 'not checked': 'Not checked' } as const

export default async function TrustPage({ params }: { params: Promise<{ token: string }> }) {
  const projectId = projectFromTrustToken((await params).token)
  if (!projectId) notFound()
  const admin = createServiceClient()
  const { data: project } = await admin.from('projects').select('name, files').eq('id', projectId).maybeSingle()
  if (!project) notFound()
  const { data: scan } = await admin.from('security_scans').select('critical_count, reachable, created_at').eq('project_id', projectId).order('created_at', { ascending: false }).limit(1).maybeSingle()
  const checks = trustChecks({ keysFound: scanForExposedSecrets(project.files ?? {}).findings.length, scan })

  return (
    <main style={{ maxWidth: 560, margin: '48px auto', padding: '0 20px' }}>
      <h1 style={{ fontSize: 24, marginBottom: 4 }}>Safety checks for {project.name}</h1>
      <p style={{ marginBottom: 20, opacity: 0.75 }}>Automated checks run by WyberAi. They look for two kinds of common mistake. They are not a full security audit.</p>
      <ul style={{ listStyle: 'none', padding: 0 }}>
        {checks.map(c => (
          <li key={c.name} style={{ padding: '12px 0', borderTop: '1px solid rgba(127,127,127,0.3)' }}>
            <div>{c.name}</div>
            <strong>{MARK[c.result]}</strong>{c.when ? <span style={{ opacity: 0.7 }}> on {c.when}</span> : null}
          </li>
        ))}
      </ul>
    </main>
  )
}
