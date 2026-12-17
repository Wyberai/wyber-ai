export const runtime = 'nodejs'
export const maxDuration = 60

import { NextRequest, NextResponse } from 'next/server'
import { createClient, createServiceClient, createAdminClient } from '@/lib/supabase/server'
import { encrypt, decrypt } from '@/lib/secrets-crypto'
import { rateLimit } from '@/lib/rate-limit'
import { overAiAllowance } from '@/lib/ai-allowance'
import { canEditProject } from '@/lib/project-access'
import { createAnthropic } from '@/lib/ai-usage'
import { cheapModelCall } from '@/lib/understand/model-call'
import { businessContext } from '@/lib/block-words'
import { VIDEO_PROVIDERS, checkKey, checkVideo, looksLikeModel, providerFor, providerOfUrl, startVideo } from '@/lib/video-tools/providers'
import { listVideoTools, runVideoTool } from '@/lib/video-tools/mcp'
import { downloadVideo } from '@/lib/video-tools/download'
import { suggestCommand } from '@/lib/video-tools/command'
import { isFinancialUrl } from '@/lib/financials/providers'

// The person's own video tools, for making a video for a project: a key at a video service, or an MCP server of theirs.
// They are kept in their MCP connections table (encrypted, closed to the browser), so every query is limited to their id.
// Nothing here is charged: the video is made and paid for at their own service. The command is theirs to edit and it is
// only sent when they press Create.

const MAX_TOOLS = 8
const BUCKET = 'wyber-assets'
const text = (v: unknown) => (typeof v === 'string' ? v : v && typeof v === 'object' && typeof (v as { content?: unknown }).content === 'string' ? (v as { content: string }).content : '')

const fail = (error: string, status = 400) => NextResponse.json({ error }, { status })
const reason = (err: unknown) => (err instanceof Error ? err.message.slice(0, 200) : 'unknown error')

async function caller() {
  const { data: { user } } = await (await createClient()).auth.getUser()
  return user
}

export async function GET() {
  const user = await caller()
  if (!user) return fail('Unauthorized', 401)
  const { data, error } = await createServiceClient().from('user_mcp_connections').select('id, name, url').eq('user_id', user.id).order('created_at')
  const providers = VIDEO_PROVIDERS.map(p => ({ id: p.id, label: p.label, keyHint: p.keyHint, defaultModel: p.defaultModel, models: p.models, modelHelp: p.modelHelp }))
  if (error) return NextResponse.json({ available: false, providers })
  const tools = (data ?? []).filter(r => !isFinancialUrl(r.url)).map(r => { const p = providerOfUrl(r.url); return { id: r.id as string, name: r.name as string, kind: p ? 'api' : 'mcp', provider: p?.id ?? null } })
  return NextResponse.json({ available: true, providers, tools })
}

export async function POST(req: NextRequest) {
  const user = await caller()
  if (!user) return fail('Unauthorized', 401)
  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null
  const action = String(body?.action ?? '')
  const db = createServiceClient()

  if (action === 'add_api') {
    if (!rateLimit(`video-tools-add:${user.id}`, 20, 600_000).allowed) return fail('Too many attempts. Wait a few minutes.', 429)
    const provider = providerFor(String(body?.provider ?? ''))
    const key = String(body?.key ?? '').trim()
    if (!provider) return fail('Pick one of the listed services.')
    if (key.length < 8 || key.length > 400 || /\s/.test(key)) return fail('That does not look like an API key.')
    if ((await checkKey(provider.id, key)) === 'no') return fail(`${provider.label} did not accept that key.`)
    let encrypted: string
    try { encrypted = encrypt(key) } catch { return fail('Keys cannot be stored safely right now.', 500) }
    const { data: rows } = await db.from('user_mcp_connections').select('id, url').eq('user_id', user.id)
    const same = (rows ?? []).find(r => providerOfUrl(r.url)?.id === provider.id)
    if (same) {
      const { error } = await db.from('user_mcp_connections').update({ token_encrypted: encrypted }).eq('id', same.id).eq('user_id', user.id)
      return error ? fail('Could not save the key.', 500) : NextResponse.json({ tool: { id: same.id, name: provider.label, kind: 'api', provider: provider.id } })
    }
    if ((rows?.length ?? 0) >= MAX_TOOLS) return fail(`You can keep up to ${MAX_TOOLS} connections. Remove one first.`)
    const { data, error } = await db.from('user_mcp_connections').insert({ user_id: user.id, name: provider.label, url: provider.url, token_encrypted: encrypted }).select('id, name').single()
    if (error || !data) return fail('Could not save the key.', 500)
    return NextResponse.json({ tool: { id: data.id, name: data.name, kind: 'api', provider: provider.id } })
  }

  if (action === 'suggest') {
    if (!rateLimit(`video-suggest:${user.id}`, 30, 600_000).allowed) return fail('Too many at once. Wait a few minutes.', 429)
    const tooMany = await overAiAllowance(user.id)
    if (tooMany) return tooMany
    const projectId = String(body?.projectId ?? '')
    const admin = await createAdminClient()
    if (!(await canEditProject(admin, user.id, projectId))) return fail('Project not found', 404)
    const { data: project } = await admin.from('projects').select('name, first_prompt, files').eq('id', projectId).single()
    if (!project) return fail('Project not found', 404)
    const files = Object.fromEntries(Object.entries((project.files ?? {}) as Record<string, unknown>).map(([k, v]) => [k, text(v)]))
    const context = businessContext(String(project.name ?? ''), String(project.first_prompt ?? ''), files)
    let call = null
    try { call = cheapModelCall(createAnthropic('video-command')) } catch { call = null }
    return NextResponse.json({ command: await suggestCommand(context, String(project.name ?? ''), String(project.first_prompt ?? ''), call) })
  }

  // Everything below works on one saved connection of the caller's.
  const { data: row } = await db.from('user_mcp_connections').select('id, name, url, token_encrypted').eq('id', String(body?.id ?? '')).eq('user_id', user.id).maybeSingle()
  if (!row) return fail('Connection not found', 404)
  const provider = providerOfUrl(row.url)
  let secret: string | undefined
  try { secret = row.token_encrypted ? decrypt(row.token_encrypted) : undefined } catch { return fail('The saved key cannot be read. Save it again.', 500) }

  if (action === 'remove') {
    const { error } = await db.from('user_mcp_connections').delete().eq('id', row.id).eq('user_id', user.id)
    return error ? fail('Could not remove it.', 500) : NextResponse.json({ ok: true })
  }

  if (action === 'tools') {
    if (provider) return NextResponse.json({ tools: [] })
    try { return NextResponse.json(await listVideoTools({ url: row.url, token: secret })) } catch (err) { return fail(reason(err), 502) }
  }

  if (action === 'create' || action === 'status') {
    const projectId = String(body?.projectId ?? '')
    const admin = await createAdminClient()
    if (!(await canEditProject(admin, user.id, projectId))) return fail('Project not found', 404)

    // Keeps the finished video with the project: the services' own links stop working after a while.
    const keep = async (link: string) => {
      const video = await downloadVideo(link)
      const path = `project-videos/${projectId}/${Date.now()}.${video.ext}`
      const up = await admin.storage.from(BUCKET).upload(path, video.bytes, { contentType: video.type, upsert: false })
      if (up.error) throw new Error('The video was made but could not be saved. It may be larger than the storage allows.')
      return admin.storage.from(BUCKET).getPublicUrl(path).data.publicUrl
    }

    try {
      if (action === 'status') {
        if (!provider || !secret) return fail('Only a service key can be checked this way.')
        if (!rateLimit(`video-status:${user.id}`, 240, 600_000).allowed) return fail('Too many checks. Wait a moment.', 429)
        const check = await checkVideo(provider.id, secret, String(body?.handle ?? ''))
        if (check.state === 'running') return NextResponse.json({ state: 'running' })
        if (check.state === 'failed') return NextResponse.json({ state: 'failed', reason: check.reason })
        return NextResponse.json({ state: 'done', url: await keep(check.url) })
      }

      if (!rateLimit(`video-create:${user.id}`, 10, 600_000).allowed) return fail('That is a lot of videos in a short time. Wait a few minutes.', 429)
      const command = String(body?.command ?? '').trim()
      if (command.length < 5) return fail('Write what the video should show.')
      if (command.length > 1500) return fail('Keep the command under 1,500 characters.')

      if (provider) {
        const model = String(body?.model ?? provider.defaultModel).trim()
        if (!looksLikeModel(provider.id, model)) return fail('That model name does not look right.')
        if (!secret) return fail('No key saved for this service.')
        const started = await startVideo(provider.id, secret, model, command)
        if ('error' in started) return fail(started.error, 502)
        return NextResponse.json({ state: 'running', handle: started.handle })
      }

      const toolName = String(body?.tool ?? '')
      const input = String(body?.input ?? '')
      if (!toolName || !input) return fail('Choose the tool and the input that takes the command.')
      const made = await runVideoTool({ url: row.url, token: secret }, toolName, input, command)
      if (!made.url) return NextResponse.json({ state: 'noVideo', text: made.text || 'The tool answered but gave no video address.' })
      return NextResponse.json({ state: 'done', url: await keep(made.url) })
    } catch (err) {
      return fail(reason(err), 502)
    }
  }

  return fail('Unknown action')
}
