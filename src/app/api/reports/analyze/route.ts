export const runtime = 'nodejs'
export const maxDuration = 60

import { NextRequest, NextResponse } from 'next/server'
import { createClient, createAdminClient } from '@/lib/supabase/server'
import { canEditProject } from '@/lib/project-access'
import { overAiAllowance } from '@/lib/ai-allowance'
import { rateLimit } from '@/lib/rate-limit'
import { createAnthropic } from '@/lib/ai-usage'
import { cheapModelCall } from '@/lib/understand/model-call'
import { businessContext } from '@/lib/block-words'
import { analyzeReport, type ReportKind } from '@/lib/reports/analyze'
import { MAX_BYTES } from '@/lib/reports/csv'
import { nextSteps } from '@/lib/reports/next-steps'

// Reads a report the person downloaded (Google Search Console, Google Analytics 4 or a social network) and says what to do next.
// The file is read in memory and is not kept. The writer of the next steps never sees the file, only the figures worked out from it.

const text = (v: unknown) => (typeof v === 'string' ? v : v && typeof v === 'object' && typeof (v as { content?: unknown }).content === 'string' ? (v as { content: string }).content : '')
const KINDS = new Set(['search-console', 'ga4', 'social'])

export async function POST(req: NextRequest) {
  const { data: { user } } = await (await createClient()).auth.getUser()
  if (!user) return NextResponse.json({ error: 'Sign in first' }, { status: 401 })
  const body = (await req.json().catch(() => null)) as { projectId?: unknown; text?: unknown; kind?: unknown } | null
  const file = typeof body?.text === 'string' ? body.text : ''
  if (!file.trim()) return NextResponse.json({ error: 'Add a report first.' }, { status: 400 })
  if (file.length > MAX_BYTES) return NextResponse.json({ error: 'That file is too large. Download a shorter date range, or one report at a time.' }, { status: 413 })
  const projectId = String(body?.projectId ?? '')
  const admin = await createAdminClient()
  if (!(await canEditProject(admin, user.id, projectId))) return NextResponse.json({ error: 'Project not found' }, { status: 404 })
  if (!rateLimit(`report:${user.id}`, 30, 600_000).allowed) return NextResponse.json({ error: 'Too many at once. Wait a few minutes.' }, { status: 429 })

  const analysis = analyzeReport(file, KINDS.has(String(body?.kind)) ? (body!.kind as ReportKind) : undefined)
  if (analysis.kind === 'unknown') return NextResponse.json({ analysis, steps: [] })

  const tooMany = await overAiAllowance(user.id)
  let steps: string[]
  if (tooMany) steps = await nextSteps(analysis, '', null)
  else {
    const { data: project } = await admin.from('projects').select('name, first_prompt, files').eq('id', projectId).single()
    const files = Object.fromEntries(Object.entries((project?.files ?? {}) as Record<string, unknown>).map(([k, v]) => [k, text(v)]))
    let call = null
    try { call = cheapModelCall(createAnthropic('report-steps')) } catch { call = null }
    steps = await nextSteps(analysis, businessContext(String(project?.name ?? ''), String(project?.first_prompt ?? ''), files), call)
  }
  // The facts are for the writer, not for the browser.
  const { facts: _facts, ...shown } = analysis
  void _facts
  return NextResponse.json({ analysis: shown, steps })
}
