import { NextRequest, NextResponse } from 'next/server'
import { cleanMarkup, slopGateEnabled } from '@/lib/pipeline/slop-gate'
import { createClient, createServiceClient } from '@/lib/supabase/server'
import { rateLimit } from '@/lib/rate-limit'
import { launchPackEnabled, buildLaunchPack, summaryFromApp, summaryFromWebsite, type PackKind, type PlanSummary } from '@/lib/launch-pack'
import { loadProjectRecords } from '@/lib/project-files/records'

// Gives a project the launch pack after the fact, whichever path built it: the planned builders add it themselves, so this is for the free-form
// build, for imports and for older projects. It only ADDS files that are missing and never replaces one the person may have edited; the three
// generated scorecards (BUILD_SCORE.md, SECURITY.md, LAUNCH_CHECKLIST.md) are refreshed on request, because they describe the code as it is now.
// Off unless LAUNCH_PACK=on.
export const maxDuration = 60

const REFRESHED = ['BUILD_SCORE.md', 'SECURITY.md', 'LAUNCH_CHECKLIST.md']

const text = (v: unknown): string => (typeof v === 'string' ? v : ((v as { content?: string } | null)?.content ?? ''))

function kindOf(projectType: string | null | undefined, files: Record<string, unknown>): PackKind {
  if (projectType === 'mobile' || Object.keys(files).some(p => /^(screens\/|App\.tsx$)/.test(p)) && !Object.keys(files).some(p => p.startsWith('src/'))) return 'mobile'
  if (projectType === 'saas') return 'saas'
  if (projectType === 'website') return 'website'
  return 'webapp'
}

/** The plan the builder saved with the project, when there is one (build-spec.json). Imports and free-form builds have none. */
function planOf(kind: PackKind, files: Record<string, unknown>, prompt: string): PlanSummary | undefined {
  const raw = text(files['src/build-spec.json']) || text(files['build-spec.json'])
  if (!raw) return undefined
  try {
    const j = JSON.parse(raw)
    if (kind === 'website' && j.spec?.sections && j.copy) return summaryFromWebsite(j.spec, j.copy, prompt)
    if (j.model?.entities && j.spec?.direction) return summaryFromApp(kind === 'mobile' ? 'mobile' : kind === 'saas' ? 'saas' : 'webapp', j.spec, j.model, prompt)
  } catch { /* a plan that cannot be read is the same as no plan */ }
  return undefined
}

export async function POST(req: NextRequest) {
  if (!launchPackEnabled()) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  const { data: { user } } = await (await createClient()).auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!rateLimit(`launch-pack:${user.id}`, 20, 600_000).allowed) return NextResponse.json({ error: 'Too many requests. Wait a few minutes.' }, { status: 429 })
  const { projectId, refresh } = (await req.json().catch(() => ({}))) as { projectId?: string; refresh?: boolean }
  if (!projectId) return NextResponse.json({ error: 'Missing projectId' }, { status: 400 })

  const db = createServiceClient()
  const { data: project } = await db.from('projects').select('*').eq('id', projectId).maybeSingle()
  const { canEditProject } = await import('@/lib/project-access')
  if (!project || !(await canEditProject(db, user.id, projectId))) return NextResponse.json({ error: 'Project not found' }, { status: 404 })

  const files = (project.files ?? {}) as Record<string, unknown>
  const hasCode = Object.keys(files).some(p => /\.(tsx?|jsx?|html)$/.test(p) && !p.startsWith('docs/'))
  if (!hasCode) return NextResponse.json({ error: 'There is no code to check yet.' }, { status: 400 })

  const kind = kindOf(project.project_type, files)
  const records = await loadProjectRecords(db, project)
  const prompt = records.requests[0]?.text ?? String(project.name ?? '')
  const flat: Record<string, string> = {}
  // The scorecards are rebuilt from scratch on a refresh, so they are left out of what the pack sees as already there.
  for (const [p, v] of Object.entries(files)) if (!(refresh && REFRESHED.includes(p))) flat[p] = text(v)
  const pack = buildLaunchPack({ kind, name: String(project.name ?? ''), prompt, files: flat, plan: planOf(kind, files, prompt), records })

  // Only what is missing, plus the scorecards when asked.
  const add: Record<string, string> = {}
  for (const [p, c] of Object.entries(pack)) if (!(p in files) || (refresh && REFRESHED.includes(p))) add[p] = c
  if (!Object.keys(add).length) return NextResponse.json({ added: [], files: {} })

  const lang = (p: string) => (p.endsWith('.md') ? 'markdown' : p.endsWith('.svg') || p.endsWith('.html') ? 'html' : p.endsWith('.json') ? 'json' : 'plaintext')
  const merged = { ...files, ...Object.fromEntries(Object.entries(add).map(([p, c]) => [p, { path: p, content: c, language: lang(p) }])) }
  // A page built free-form never passed the wording check, so it gets the safe fixes the first time. Imported code is left alone.
  const cleaned: Record<string, { path: string; content: string; language: string }> = {}
  if (slopGateEnabled() && !refresh && project.first_prompt && !Object.keys(files).some(p => p.startsWith('docs/wyber/'))) {
    for (const [p, v] of Object.entries(files)) {
      if (!/^src\/(?!wyber-).*\.(tsx|jsx)$/.test(p)) continue
      const next = cleanMarkup(text(v))
      if (next !== text(v)) cleaned[p] = { path: p, content: next, language: 'typescript' }
    }
    Object.assign(merged, cleaned)
  }
  const { error } = await db.from('projects').update({ files: merged, updated_at: new Date().toISOString() }).eq('id', projectId)
  if (error) return NextResponse.json({ error: 'Could not save the launch pack.' }, { status: 500 })
  return NextResponse.json({ added: Object.keys(add), files: { ...Object.fromEntries(Object.entries(add).map(([p, c]) => [p, { path: p, content: c, language: lang(p) }])), ...cleaned } })
}
