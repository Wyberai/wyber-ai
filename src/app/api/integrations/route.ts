import { NextRequest, NextResponse } from 'next/server'
import { createClient, createAdminClient } from '@/lib/supabase/server'
import { rateLimit } from '@/lib/rate-limit'
import { encrypt } from '@/lib/secrets-crypto'
import { looksLikeModelId } from '@/lib/own-model'
import { SERVICES, customService, serviceById, validateCustom, type CustomApi, type Service } from '@/lib/integrations/catalog'
import { integrationFiles, modelEnvName } from '@/lib/integrations/generate'
import { testService } from '@/lib/integrations/test-connection'
import { mobileBackendEnabled } from '@/lib/mobile-backend/flag'
import { addConnected } from '@/lib/mobile-backend/gateway'
import { mobileClientFile } from '@/lib/mobile-backend/client-file'

// One-touch integrations. GET lists what can be connected. POST connects one: the key is checked with the service first (a key it refuses is
// never saved), saved encrypted in the person's vault, and the server function, the small client and a note are written into the project.
// Nothing here puts a key in the project's code. Off unless INTEGRATIONS=on.
export const maxDuration = 60

const enabled = () => process.env.INTEGRATIONS === 'on'
const refuse = (status: number, error: string) => NextResponse.json({ error }, { status })

export async function GET() {
  if (!enabled()) return refuse(404, 'Not found')
  const { data: { user } } = await (await createClient()).auth.getUser()
  if (!user) return refuse(401, 'Unauthorized')
  return NextResponse.json({
    services: SERVICES.map(s => ({ id: s.id, name: s.name, group: s.group, does: s.does, kind: s.kind, secrets: s.secrets, docs: s.docs })),
  })
}

interface Body { projectId?: string; service?: string; secrets?: Record<string, string>; model?: string; custom?: Partial<CustomApi>; check?: boolean; refresh?: boolean }

export async function POST(req: NextRequest) {
  if (!enabled()) return refuse(404, 'Not found')
  const { data: { user } } = await (await createClient()).auth.getUser()
  if (!user) return refuse(401, 'Unauthorized')
  if (!rateLimit(`integrations:${user.id}`, 30, 600_000).allowed) return refuse(429, 'Too many attempts. Wait a few minutes.')
  const b = ((await req.json().catch(() => null)) ?? {}) as Body

  // Which service: one from the list, or an API the person described.
  let service: Service | undefined
  if (b.service === 'custom') {
    const problems = validateCustom(b.custom ?? {})
    if (problems.length) return refuse(400, problems.join(' '))
    service = customService({ ...(b.custom as CustomApi), allowPrefix: b.custom?.allowPrefix || '/' })
  } else service = serviceById(String(b.service ?? ''))
  if (!service) return refuse(400, 'Choose a service.')

  // The values: only the fields this service names, trimmed, plain text with no spaces or line breaks.
  const values: Record<string, string> = {}
  for (const f of service.secrets) {
    const v = String(b.secrets?.[f.name] ?? '').trim()
    if (!v) return refuse(400, `Add the ${f.label.toLowerCase()}.`)
    if (v.length > 2000 || /[\s\u0000-\u001f]/.test(v)) return refuse(400, `That ${f.label.toLowerCase()} does not look right.`)
    values[f.name] = v
  }

  const check = await testService(service, values)
  if (check.status === 'no') return refuse(400, service.kind === 'webhook' ? `That is not a ${service.name} address.` : `${service.name} did not accept that key.`)
  if (check.status === 'unknown') return refuse(502, `Could not check the key with ${service.name}. Try again.`)
  if (b.check) return NextResponse.json({ ok: true, checked: check.status === 'yes', limited: check.status === 'limited', models: check.models ?? [] })

  let model = ''
  if (service.kind === 'ai') {
    model = String(b.model ?? '').trim()
    if (!model || !looksLikeModelId(model)) return refuse(400, 'Choose a model.')
    if (check.models?.length && !check.models.includes(model)) return refuse(400, 'That model is not on your account. Pick one from the list.')
  }

  const projectId = String(b.projectId ?? '')
  if (!projectId) return refuse(400, 'Missing project.')
  const admin = await createAdminClient()
  const { canEditProject } = await import('@/lib/project-access')
  const { data: project } = await admin.from('projects').select('id, files, project_type').eq('id', projectId).maybeSingle()
  if (!project || !(await canEditProject(admin, user.id, projectId))) return refuse(404, 'Project not found')
  const isMobile = project.project_type === 'mobile'
  // A phone app cannot run a server function, so with the app backend on it calls the gateway on our server instead (the key stays in the vault).
  if (isMobile && !mobileBackendEnabled()) return refuse(400, 'Mobile apps cannot call a server function of their own yet. Connect it to a web app, website or SaaS.')

  // Save the keys to the vault, then write the files. Existing files are never replaced unless asked.
  const now = new Date().toISOString()
  const toSave: Record<string, string> = { ...values, ...(model ? { [modelEnvName(service)]: model } : {}) }
  for (const [name, value] of Object.entries(toSave)) {
    const { error } = await admin.from('user_secrets').upsert({ user_id: user.id, name, value_encrypted: encrypt(value), updated_at: now }, { onConflict: 'user_id,name' })
    if (error) return refuse(500, 'Could not save the key safely.')
  }
  const files = (project.files ?? {}) as Record<string, unknown>
  const written: Array<{ path: string; content: string; language: string }> = []
  const skipped: string[] = []
  const generated = isMobile
    ? [mobileClientFile(service), { path: 'mobile-integrations.json', content: addConnected(files, { id: service.id, ...(model ? { model } : {}), ...(b.service === 'custom' ? { custom: { ...(b.custom as CustomApi), allowPrefix: b.custom?.allowPrefix || '/' } } : {}) }) }]
    : integrationFiles(service, model || undefined)
  for (const f of generated) {
    if (f.path in files && !b.refresh && f.path !== 'mobile-integrations.json') { skipped.push(f.path); continue }
    written.push({ path: f.path, content: f.content, language: f.path.endsWith('.md') ? 'markdown' : f.path.endsWith('.json') ? 'json' : 'typescript' })
  }
  if (written.length) {
    const merged = { ...files, ...Object.fromEntries(written.map(w => [w.path, w])) }
    const { error } = await admin.from('projects').update({ files: merged, updated_at: now }).eq('id', projectId)
    if (error) return refuse(500, 'Could not add the files to the project.')
  }
  return NextResponse.json({
    connected: true, checked: check.status === 'yes', service: service.id, name: service.name,
    secretsSaved: Object.keys(toSave), written: written.map(w => w.path), skipped,
    files: Object.fromEntries(written.map(w => [w.path, w])),
    note: isMobile ? 'Your phone app calls this through the app backend, which holds the key. The person using the app must be signed in. The key is never inside the app.' : 'The server function runs once the project is deployed to Vercel (your own account, from the GitHub panel). It does not run in the editor preview or on a page published by WyberAi, so the first real call happens after you deploy.',
  })
}
