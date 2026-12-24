import { NextRequest, NextResponse } from 'next/server'
import { createClient, createServiceClient } from '@/lib/supabase/server'
import { holidayLockResponse } from '@/lib/offers/holiday-server'
import { rateLimit } from '@/lib/rate-limit'
import { ownKeyEnabled } from '@/lib/own-key'
import { sanitizeFiles } from '@/lib/sanitize-files'
import { scanForExposedSecrets } from '@/lib/security-scan'
import { toStandaloneHtml } from '@/lib/standalone-html'
import { HostingError, deployToNetlify, loadHosting, netlifyEnabled, netlifySiteName } from '@/lib/own-hosting'

// Deploys a project's page into the signed-in person's OWN Netlify account, as one static page (the same page the editor preview builds).
// Off unless NETLIFY_HOSTING=on. Nothing is hosted by us and nothing is charged.
export const maxDuration = 120

export async function POST(req: NextRequest) {
  if (!ownKeyEnabled() || !netlifyEnabled()) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  try {
    const { data: { user } } = await (await createClient()).auth.getUser()
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    if (!rateLimit(`netlify-deploy:${user.id}`, 10, 600_000).allowed) return NextResponse.json({ error: 'Too many deploys in a short time. Please wait a few minutes.' }, { status: 429 })
    const { projectId } = (await req.json().catch(() => ({}))) as { projectId?: string }
    if (!projectId) return NextResponse.json({ error: 'Missing projectId' }, { status: 400 })

    const db = createServiceClient()
    const { data: project } = await db.from('projects').select('id, name, files, project_type').eq('id', projectId).eq('user_id', user.id).maybeSingle()
    if (!project) return NextResponse.json({ error: 'Project not found' }, { status: 404 })
    const locked = await holidayLockResponse(db, user.id)
    if (locked) return locked
    if (project.project_type === 'mobile') return NextResponse.json({ error: 'Mobile apps are not deployed to Netlify. Use WyberAi Go or an APK build.' }, { status: 400 })

    const cred = await loadHosting(db, user.id, 'netlify')
    if (!cred) return NextResponse.json({ error: 'Add your Netlify token in Settings, API Keys, Your own hosting first.', needsToken: true }, { status: 400 })

    const clean = sanitizeFiles((project.files ?? {}) as Record<string, { content: string }>)
    const leak = scanForExposedSecrets(clean as Record<string, { content: string } | string>)
    if (!leak.ok) return NextResponse.json({ blocked: true, kind: 'secret', message: 'Deploy blocked: a secret key that must stay server-side is exposed in your shipped code.', findings: leak.findings }, { status: 409 })

    const { POST: bundle } = await import('@/app/api/web-bundle/route')
    const built = await bundle(new NextRequest('http://internal.invalid/api/web-bundle', { method: 'POST', body: JSON.stringify({ files: clean, projectId }) }))
    const out = await built.json().catch(() => ({})) as { html?: string; error?: string }
    if (!out.html || out.error) return NextResponse.json({ error: `The page could not be built: ${out.error ?? 'no output'}` }, { status: 502 })

    const JSZip = (await import('jszip')).default
    const zip = new JSZip()
    zip.file('index.html', toStandaloneHtml(out.html, String(project.name ?? '')))
    const deployed = await deployToNetlify({ token: cred.token, siteName: netlifySiteName(project.name, projectId), zip: await zip.generateAsync({ type: 'uint8array' }) })

    try {
      await db.from('projects').update({ deployed_url: deployed.url }).eq('id', projectId)
      await db.from('deployments').insert({ project_id: projectId, user_id: user.id, vercel_deploy_id: deployed.id, url: deployed.url, status: 'building', triggered_by: 'own-netlify' })
    } catch (e) { console.error('[netlify-deploy] could not record the deployment', e) }

    return NextResponse.json({ url: deployed.url, deploymentId: deployed.id, message: 'Sent to your Netlify account as one static page. It is live in a few seconds. Server functions and a database connection are not part of this kind of deploy.' })
  } catch (e) {
    if (e instanceof HostingError) return NextResponse.json({ error: e.message }, { status: e.status })
    console.error('[netlify-deploy] failed', e)
    return NextResponse.json({ error: 'The deploy could not be started. Try again.' }, { status: 500 })
  }
}
