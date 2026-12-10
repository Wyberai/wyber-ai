export const runtime = 'nodejs'
export const maxDuration = 60

import { NextRequest, NextResponse } from 'next/server'
import { createClient, createAdminClient } from '@/lib/supabase/server'
import { canEditProject } from '@/lib/project-access'
import { rateLimit } from '@/lib/rate-limit'
import { overAiAllowance } from '@/lib/ai-allowance'
import { createAnthropic } from '@/lib/ai-usage'
import { cheapModelCall } from '@/lib/understand/model-call'
import { businessContext } from '@/lib/block-words'
import { NETWORKS, networkById, problemsWith, type NetworkId } from '@/lib/social/networks'
import { weekIdeas, writeDrafts } from '@/lib/social/draft'

// Writes social posts for a project the caller may edit. It posts nothing and is not charged: the person edits the text and opens each
// network themselves.

const text = (v: unknown) => (typeof v === 'string' ? v : v && typeof v === 'object' && typeof (v as { content?: unknown }).content === 'string' ? (v as { content: string }).content : '')

export async function POST(req: NextRequest) {
  const { data: { user } } = await (await createClient()).auth.getUser()
  if (!user) return NextResponse.json({ error: 'Sign in first' }, { status: 401 })
  const tooMany = await overAiAllowance(user.id)
  if (tooMany) return tooMany
  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null
  const projectId = String(body?.projectId ?? '')
  const admin = await createAdminClient()
  if (!(await canEditProject(admin, user.id, projectId))) return NextResponse.json({ error: 'Project not found' }, { status: 404 })
  if (!rateLimit(`social:${user.id}`, 40, 600_000).allowed) return NextResponse.json({ error: 'Too many at once. Wait a few minutes.' }, { status: 429 })

  const { data: project } = await admin.from('projects').select('name, first_prompt, files').eq('id', projectId).single()
  if (!project) return NextResponse.json({ error: 'Project not found' }, { status: 404 })
  const files = Object.fromEntries(Object.entries((project.files ?? {}) as Record<string, unknown>).map(([k, v]) => [k, text(v)]))
  const name = String(project.name ?? '')
  const first = String(project.first_prompt ?? '')
  const context = businessContext(name, first, files)
  let call = null
  try { call = cheapModelCall(createAnthropic('social-drafts')) } catch { call = null }

  if (body?.action === 'ideas') return NextResponse.json({ ideas: await weekIdeas(context, name, call) })

  const networks = (Array.isArray(body?.networks) ? body.networks : []).map(String).filter(n => networkById(n)).slice(0, NETWORKS.length) as NetworkId[]
  if (!networks.length) return NextResponse.json({ error: 'Pick at least one network.' }, { status: 400 })
  const goal = String(body?.goal ?? '').replace(/\s+/g, ' ').trim().slice(0, 400)
  const drafts = await writeDrafts(context, name, first, goal, networks, call)
  return NextResponse.json({ drafts, problems: Object.fromEntries(networks.map(n => [n, problemsWith(n, { ...drafts[n]!, media: undefined })])) })
}
