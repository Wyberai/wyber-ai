export const runtime = 'nodejs'
export const maxDuration = 60

import { NextRequest, NextResponse } from 'next/server'
import { createClient, createAdminClient } from '@/lib/supabase/server'
import { canEditProject } from '@/lib/project-access'
import { rateLimitDb } from '@/lib/rate-limit-db'
import { overAiAllowance } from '@/lib/ai-allowance'
import { createAnthropic } from '@/lib/ai-usage'
import { CHEAP_MODEL, CHEAP_THINKING } from '@/lib/models'
import { businessContext } from '@/lib/block-words'
import { pictureCredits, videoCredits } from '@/lib/social/media'
import { PROFILE_SYSTEM, PROFILE_TOOL, SUGGEST_TOOL, cleanCards, cleanProfile, forBrowser, mergeCards, socialStudioOffered, suggestMessage, suggestSystem, toCards } from '@/lib/social/studio'

// The Social Studio board for one project: load it, save it, fill in the profile, suggest the next posts.
// Posts nothing and charges nothing. Only someone who can edit the project may read or change it.

const refuse = (status: number, error: string) => NextResponse.json({ error }, { status })
const NOT_READY = 'Social Studio is not set up yet.'
const TRY_AGAIN = 'Could not do that just now. Try again.'

export async function POST(req: NextRequest) {
  if (!socialStudioOffered()) return refuse(404, 'Not found')
  const { data: { user } } = await (await createClient()).auth.getUser()
  if (!user) return refuse(401, 'Sign in first')
  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null
  const projectId = typeof body?.projectId === 'string' ? body.projectId : ''
  const admin = await createAdminClient()
  if (!projectId || !(await canEditProject(admin, user.id, projectId))) return refuse(404, 'Project not found')

  const { data: row, error: readError } = await admin.from('social_studio').select('profile, cards').eq('project_id', projectId).maybeSingle()
  if (readError) { console.error('[social-studio] read', readError.message); return refuse(503, NOT_READY) }
  const studio = { profile: row?.profile ? cleanProfile(row.profile) : null, cards: cleanCards(row?.cards) }
  const save = async () => {
    const { error } = await admin.from('social_studio').upsert({ project_id: projectId, profile: studio.profile, cards: studio.cards, updated_at: new Date().toISOString() })
    if (error) console.error('[social-studio] save', error.message)
    return !error
  }

  const answer = () => NextResponse.json({ profile: studio.profile, cards: forBrowser(studio.cards), prices: { picture: pictureCredits(), video: videoCredits() } })
  const action = body?.action
  if (action === 'load') return answer()
  if (action === 'save') {
    if (body?.profile) studio.profile = cleanProfile(body.profile)
    if (Array.isArray(body?.cards)) studio.cards = mergeCards(studio.cards, body.cards)
    return (await save()) ? answer() : refuse(500, TRY_AGAIN)
  }
  if (action !== 'profile' && action !== 'suggest') return refuse(400, 'Unknown action')
  if (action === 'suggest' && !studio.profile?.sells) return refuse(400, 'Say what your business sells first.')

  const tooMany = await overAiAllowance(user.id)
  if (tooMany) return tooMany
  if (!(await rateLimitDb(`social-studio:${projectId}`, 30, 86_400_000)).allowed) return refuse(429, 'That is plenty for today. Come back tomorrow.')

  const ask = async (system: string, content: string, tool: typeof PROFILE_TOOL | typeof SUGGEST_TOOL) => {
    const m = await createAnthropic('social-studio').messages.create({
      model: CHEAP_MODEL, thinking: CHEAP_THINKING, max_tokens: 4000, system,
      tools: [tool], tool_choice: { type: 'tool', name: tool.name },
      messages: [{ role: 'user', content }],
    })
    return m.content.find(b => b.type === 'tool_use')?.input
  }

  try {
    if (action === 'profile') {
      const { data: project } = await admin.from('projects').select('name, first_prompt, files').eq('id', projectId).single()
      const files = (project?.files ?? {}) as Record<string, { content?: string } | string>
      const input = await ask(PROFILE_SYSTEM, businessContext(String(project?.name ?? ''), String(project?.first_prompt ?? ''), files), PROFILE_TOOL)
      if (!input) return refuse(502, TRY_AGAIN)
      // Only a draft: the owner reads it and saves it.
      return NextResponse.json({ profile: cleanProfile(input) })
    }
    const about = typeof body?.about === 'string' ? body.about.replace(/\s+/g, ' ').trim().slice(0, 300) : ''
    const now = new Date()
    const fresh = toCards(await ask(suggestSystem(studio.profile!.language), suggestMessage(studio.profile!, now.toISOString().slice(0, 10), studio.cards.slice(-12).map(c => c.text), about), SUGGEST_TOOL), now)
    if (!fresh.length) return refuse(502, TRY_AGAIN)
    // Suggestions nobody approved make way for the new ones.
    studio.cards = cleanCards([...studio.cards.filter(c => c.status !== 'suggested' || c.job || c.media), ...fresh])
    return (await save()) ? answer() : refuse(500, TRY_AGAIN)
  } catch (e) {
    console.error('[social-studio]', String(e).slice(0, 200))
    return refuse(502, TRY_AGAIN)
  }
}
