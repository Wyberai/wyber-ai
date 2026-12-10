export const runtime = 'nodejs'
export const maxDuration = 60

import { NextRequest, NextResponse } from 'next/server'
import { createClient, createAdminClient } from '@/lib/supabase/server'
import { canEditProject } from '@/lib/project-access'
import { overAiAllowance } from '@/lib/ai-allowance'
import { createAnthropic } from '@/lib/ai-usage'
import { cheapModelCall } from '@/lib/understand/model-call'
import { businessContext } from '@/lib/block-words'
import { problems, writeListing } from '@/lib/store-listing'

// Writes the Google Play and App Store listing for a phone app the caller may edit, from the project itself (its name, what it was asked
// to be and its own words), for both stores at once and held to each store's limits. Not charged, and nothing is sent to a store.
// (The older /api/store-listing writes one listing from text the editor sends; this one reads the project.)

const text = (v: unknown) => (typeof v === 'string' ? v : v && typeof v === 'object' && typeof (v as { content?: unknown }).content === 'string' ? (v as { content: string }).content : '')

export async function POST(req: NextRequest) {
  const { data: { user } } = await (await createClient()).auth.getUser()
  if (!user) return NextResponse.json({ error: 'Sign in first' }, { status: 401 })
  const tooMany = await overAiAllowance(user.id)
  if (tooMany) return tooMany
  const body = (await req.json().catch(() => null)) as { projectId?: unknown } | null
  const projectId = String(body?.projectId ?? '')
  const admin = await createAdminClient()
  if (!(await canEditProject(admin, user.id, projectId))) return NextResponse.json({ error: 'Project not found' }, { status: 404 })

  const { data: project } = await admin.from('projects').select('name, first_prompt, files').eq('id', projectId).single()
  if (!project) return NextResponse.json({ error: 'Project not found' }, { status: 404 })
  const files = Object.fromEntries(Object.entries((project.files ?? {}) as Record<string, unknown>).map(([k, v]) => [k, text(v)]))
  const name = String(project.name ?? ''), first = String(project.first_prompt ?? '')
  let call = null
  try { call = cheapModelCall(createAnthropic('store-listing-project')) } catch { call = null }
  const listing = await writeListing(businessContext(name, first, files), name, first, call)
  return NextResponse.json({ listing, problems: problems(listing) })
}
