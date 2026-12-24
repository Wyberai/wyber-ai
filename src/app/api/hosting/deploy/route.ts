import { NextRequest, NextResponse } from 'next/server'
import { createClient, createServiceClient } from '@/lib/supabase/server'
import { holidayLockResponse } from '@/lib/offers/holiday-server'
import { rateLimit } from '@/lib/rate-limit'
import { ownKeyEnabled } from '@/lib/own-key'
import { sanitizeFiles } from '@/lib/sanitize-files'
import { scanForExposedSecrets, } from '@/lib/security-scan'
import { getDeployEnvVars } from '@/lib/deploy-env'
import { ensureEntryPoints, getBuildScaffold } from '@/lib/deploy-scaffold'
import { HostingError, deployToVercel, loadHosting, vercelProjectName } from '@/lib/own-hosting'

// Deploys a project into the signed-in person's OWN Vercel account, with their saved token. Same files, same security gate and the same
// saved settings (their secrets and connected database) as the platform deploy, but nothing is hosted by us and nothing is charged.
export const maxDuration = 120

export async function POST(req: NextRequest) {
  if (!ownKeyEnabled()) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  try {
    const { data: { user } } = await (await createClient()).auth.getUser()
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    if (!rateLimit(`hosting-deploy:${user.id}`, 10, 600_000).allowed) return NextResponse.json({ error: 'Too many deploys in a short time. Please wait a few minutes.' }, { status: 429 })

    const { projectId } = (await req.json().catch(() => ({}))) as { projectId?: string }
    if (!projectId) return NextResponse.json({ error: 'Missing projectId' }, { status: 400 })

    const db = createServiceClient()
    // The owner only, and the files come from the saved project, never from the request.
    const { data: project } = await db.from('projects').select('id, name, files, project_type').eq('id', projectId).eq('user_id', user.id).maybeSingle()
    if (!project) return NextResponse.json({ error: 'Project not found' }, { status: 404 })
    const locked = await holidayLockResponse(db, user.id)
    if (locked) return locked
    if (project.project_type === 'mobile') return NextResponse.json({ error: 'Mobile apps are not deployed to Vercel. Use WyberAi Go or an APK build.' }, { status: 400 })

    const cred = await loadHosting(db, user.id, 'vercel')
    if (!cred) return NextResponse.json({ error: 'Add your Vercel token in Settings, API Keys, Your own hosting first.', needsToken: true }, { status: 400 })

    const scaffold = getBuildScaffold('react-vite', project.name ?? 'My App')
    const merged: Record<string, string> = { ...scaffold }
    for (const [path, f] of Object.entries((project.files ?? {}) as Record<string, { content?: string } | string>)) {
      const content = typeof f === 'string' ? f : (f?.content ?? '')
      if (content.trim()) merged[path.replace(/^\//, '')] = content
    }
    const sanitized = sanitizeFiles(ensureEntryPoints(merged, 'react-vite') as Record<string, string>)

    // A server-only secret in code that ships to the browser is a guaranteed compromise: no deploy, whoever's account it goes to.
    const secrets = scanForExposedSecrets(sanitized)
    if (!secrets.ok) {
      return NextResponse.json({ blocked: true, kind: 'secret', message: 'Deploy blocked: a secret key that must stay server-side is exposed in your shipped code.', findings: secrets.findings }, { status: 409 })
    }

    const files = Object.entries(sanitized).map(([path, val]) => {
      const content = typeof val === 'string' ? val : ((val as { content?: string })?.content ?? '')
      return { file: path, data: Buffer.from(content).toString('base64'), encoding: 'base64' as const }
    })
    const env = await getDeployEnvVars(projectId, user.id)
    const name = vercelProjectName(project.name, projectId)

    // vite build directly, never `npm run build` (see the platform deploy for why).
    const deployed = await deployToVercel({
      token: cred.token, teamId: cred.teamId, name, files, env,
      projectSettings: { framework: 'vite', buildCommand: 'npx vite build', outputDirectory: 'dist', installCommand: 'npm install' },
    })

    try {
      await db.from('projects').update({ deployed_url: deployed.url }).eq('id', projectId)
      await db.from('deployments').insert({ project_id: projectId, user_id: user.id, vercel_deploy_id: deployed.id, url: deployed.url, status: 'building', triggered_by: 'own-vercel' })
    } catch (e) { console.error('[hosting-deploy] could not record the deployment', e) }

    return NextResponse.json({ url: deployed.url, deploymentId: deployed.id, inspectUrl: 'https://vercel.com/dashboard', message: 'Deployment started in your Vercel account. It takes a minute or two to finish building.' })
  } catch (e) {
    if (e instanceof HostingError) return NextResponse.json({ error: e.message }, { status: e.status })
    console.error('[hosting-deploy] failed', e)
    return NextResponse.json({ error: 'The deploy could not be started. Try again.' }, { status: 500 })
  }
}
