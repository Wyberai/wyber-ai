import { NextRequest, NextResponse } from 'next/server'
import { createClient, createAdminClient } from '@/lib/supabase/server'
import { mayActOnProject } from '@/lib/project-access'
import { rateLimit } from '@/lib/rate-limit'
import { GALLERY } from '@/lib/component-gallery'
import { addBlock, swapSection, type Files } from '@/lib/design-blocks'
import { addNativeBlock, NATIVE_BLOCKS, nativePrice } from '@/lib/native-blocks'
import { blockPrice, blockReason } from '@/lib/block-price'
import { businessContext, fillUsage, needsOwnerFacts } from '@/lib/block-words'
import { createAnthropic } from '@/lib/ai-usage'
import { cheapModelCall } from '@/lib/understand/model-call'

// Applying a component: the change is worked out here, saved, and charged here, so it cannot be had for free by editing the page in the
// browser. Nothing is charged when the component cannot be applied, or when this project already paid for it. No AI is called.

const refuse = (status: number, error: string, extra: Record<string, unknown> = {}) => NextResponse.json({ error, ...extra }, { status })

/** Which components this project has already paid for. */
export async function GET(req: NextRequest) {
  const { data: { user } } = await (await createClient()).auth.getUser()
  if (!user) return refuse(401, 'Sign in first')
  const projectId = new URL(req.url).searchParams.get('projectId') ?? ''
  const admin = await createAdminClient()
  if (!projectId || !(await mayActOnProject(admin, user.id, projectId))) return refuse(404, 'Project not found')
  const prefix = blockReason(projectId, '')
  const { data } = await admin.from('credit_usage').select('reason').eq('user_id', user.id).like('reason', `${prefix}%`)
  return NextResponse.json({ owned: ((data ?? []) as { reason: string }[]).map(r => r.reason.slice(prefix.length)) })
}

export async function POST(req: NextRequest) {
  const { data: { user } } = await (await createClient()).auth.getUser()
  if (!user) return refuse(401, 'Sign in first')
  const body = (await req.json().catch(() => null)) as { projectId?: unknown; id?: unknown; swap?: { file?: unknown; from?: unknown }; video?: unknown; files?: Record<string, unknown> } | null
  const projectId = typeof body?.projectId === 'string' ? body.projectId : ''
  const id = typeof body?.id === 'string' ? body.id : ''
  const admin = await createAdminClient()
  if (!projectId || !(await mayActOnProject(admin, user.id, projectId))) return refuse(404, 'Project not found')
  if (!rateLimit(`blocks:${user.id}`, 40, 60_000).allowed) return refuse(429, 'Too many changes at once. Wait a minute.')

  const { data: project } = await admin.from('projects').select('name, project_type, files, first_prompt').eq('id', projectId).single()
  if (!project) return refuse(404, 'Project not found')
  const saved = (project.files ?? {}) as Files
  // The editor's own copy of the pages is newer than the saved one for a moment after an edit, so it is used when sent.
  const sent = Object.fromEntries(Object.entries(body?.files ?? {}).filter(([path, content]) => typeof content === 'string' && !path.includes('..') && content.length < 400_000)) as Record<string, string>
  const current: Files = { ...saved, ...sent }

  const phone = project.project_type === 'mobile'
  const native = phone ? NATIVE_BLOCKS.find(b => b.id === id) : undefined
  const option = phone ? undefined : GALLERY.find(o => o.id === id)
  if (!native && !option) return refuse(404, 'That component was not found.')

  const extras = { video: typeof body?.video === 'string' ? body.video : undefined, topic: String(project.name ?? '') }
  const swapping = typeof body?.swap?.from === 'string' && typeof body.swap.file === 'string' ? { from: body.swap.from, file: body.swap.file } : null
  let result = native ? addNativeBlock(current, native.id, String(project.name ?? ''))
    : swapping ? swapSection(current, swapping.file, swapping.from, id, extras)
    : addBlock(current, id, extras)
  if (!result.ok) return refuse(400, result.reason, { ask: true })

  // A newly added piece is rewritten for this business first. A swap keeps the page's own words, so it needs none of this.
  if (option && !swapping) {
    const business = businessContext(String(project.name ?? ''), String(project.first_prompt ?? ''), current)
    const filled = await fillUsage(option.id, option.label, option.usage, business, cheapModelCall(createAnthropic('component-words')))
    if (!filled.ok) return refuse(503, filled.reason)
    result = addBlock(current, id, { ...extras, usage: filled.usage })
    if (!result.ok) return refuse(400, result.reason, { ask: true })
  }
  const warning = swapping ? null : needsOwnerFacts(id)
  const ownVideo = swapping?.from === id

  const reason = blockReason(projectId, id)
  const { data: bought } = await admin.from('credit_usage').select('reason').eq('user_id', user.id).eq('reason', reason).limit(1)
  const cost = bought?.length || ownVideo ? 0 : native ? nativePrice(native) : blockPrice(option!.category, option!.id)
  if (cost) {
    const { data: profile } = await admin.from('profiles').select('credits').eq('id', user.id).single()
    if ((profile?.credits ?? 0) < cost) return refuse(402, `Not enough credits. This costs ${cost}.`, { gate: 'upgrade', cost })
  }

  const next: Record<string, unknown> = { ...saved }
  for (const [path, content] of Object.entries(sent)) next[path] = { path, content, language: 'typescript' }
  for (const [path, content] of Object.entries(result.written)) next[path] = { path, content, language: 'typescript' }
  // A version to go back to, listed in History.
  await admin.from('project_snapshots').insert({ project_id: projectId, user_id: user.id, label: `Before: ${option?.label ?? native!.label}`, files: current })
  const { error } = await admin.from('projects').update({ files: next, updated_at: new Date().toISOString() }).eq('id', projectId)
  if (error) return refuse(500, 'Could not save the change. Nothing was charged.')

  let creditsRemaining: number | undefined
  if (cost) {
    const { data: deducted, error: deductErr } = await admin.rpc('deduct_credits', { p_user_id: user.id, p_amount: cost })
    if (deductErr || deducted?.new_credits === undefined) {
      await admin.from('projects').update({ files: saved }).eq('id', projectId)
      return refuse(402, 'Could not charge credits, so nothing was changed.', { gate: 'upgrade', cost })
    }
    creditsRemaining = deducted.new_credits
    await admin.from('credit_usage').insert({ user_id: user.id, amount: cost, reason, credits_before: deducted.new_credits + cost, credits_after: deducted.new_credits })
  }
  return NextResponse.json({ written: result.written, note: [result.note, warning].filter(Boolean).join(' '), cost, creditsRemaining })
}
