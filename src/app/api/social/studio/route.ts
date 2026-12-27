export const runtime = 'nodejs'
export const maxDuration = 60

import { NextRequest, NextResponse } from 'next/server'
import { createClient, createAdminClient } from '@/lib/supabase/server'
import { canEditProject } from '@/lib/project-access'
import { rateLimitDb } from '@/lib/rate-limit-db'
import { overAiAllowance } from '@/lib/ai-allowance'
import { businessContext } from '@/lib/block-words'
import { recallFor } from '@/lib/memory/book'
import { fitTo } from '@/lib/social/networks'
import { ESTIMATES } from '@/lib/social/pricing'
import { askModel, charged } from '@/lib/social/spend'
import { PROFILE_SYSTEM, PROFILE_TOOL, REWRITE_TOOL, SUGGEST_TOOL, cleanCards, cleanProfile, forBrowser, mergeCards, rewriteMessage, rewriteSystem, socialStudioOffered, suggestMessage, suggestSystem, toCards, obey, pageWords } from '@/lib/social/studio'

// The Social Studio board for one project: load it, save it, fill in the profile, suggest the next posts, change a post
// the way the owner asks. Posts nothing. Only someone who can edit the project may read or change it.

const refuse = (status: number, error: string) => NextResponse.json({ error }, { status })
const NOT_READY = 'Social Studio is not set up yet.'
const TRY_AGAIN = 'Could not do that just now. Try again.'
const POOR = (n: number) => refuse(402, `Not enough credits. You need ${n} to start this.`)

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

  /** How many visits each post's link brought. Missing until its table exists, which is not worth failing over. */
  const counted = async () => {
    const out: Record<string, number> = {}
    try {
      const { data } = await admin.from('social_clicks').select('card_id').eq('project_id', projectId).limit(5000)
      for (const r of data ?? []) out[r.card_id as string] = (out[r.card_id as string] ?? 0) + 1
    } catch { /* no counts */ }
    return out
  }
  const answer = async (spent = 0) => {
    const clicks = await counted()
    const { data: project } = await admin.from('projects').select('subdomain').eq('id', projectId).maybeSingle()
    return NextResponse.json({
      profile: studio.profile,
      cards: forBrowser(studio.cards).map(c => (clicks[c.id] ? { ...c, clicks: clicks[c.id] } : c)),
      estimates: ESTIMATES, published: !!project?.subdomain, spent,
    })
  }
  const action = body?.action
  if (action === 'load') return answer()
  if (action === 'save') {
    if (body?.profile) studio.profile = cleanProfile(body.profile)
    if (Array.isArray(body?.cards)) studio.cards = mergeCards(studio.cards, body.cards)
    return (await save()) ? answer() : refuse(500, TRY_AGAIN)
  }
  if (action !== 'profile' && action !== 'suggest' && action !== 'rewrite') return refuse(400, 'Unknown action')
  if (action === 'suggest' && !studio.profile?.sells) return refuse(400, 'Say what your business sells first.')
  const words = (v: unknown, n: number) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, n) : '')
  const card = action === 'rewrite' ? studio.cards.find(c => c.id === body?.cardId) : undefined
  const instruction = words(body?.instruction, 600)
  if (action === 'rewrite' && (!card || card.status === 'posted')) return refuse(404, 'That post is no longer there to change.')
  if (action === 'rewrite' && !instruction) return refuse(400, 'Say what to change.')

  const tooMany = await overAiAllowance(user.id)
  if (tooMany) return tooMany
  if (!(await rateLimitDb(`social-studio:${projectId}`, 40, 86_400_000)).allowed) return refuse(429, 'That is plenty for today. Come back tomorrow.')

  try {
    // What they have already told us, so they need not say it again. '' while memory is off.
    const known = action === 'rewrite' ? '' : await recallFor(admin, user.id, projectId, words(body?.about, 600) || studio.profile?.sells || 'business')
    if (action === 'profile') {
      // Setting up is on us.
      const { data: project } = await admin.from('projects').select('name, first_prompt, files').eq('id', projectId).single()
      const files = (project?.files ?? {}) as Record<string, { content?: string } | string>
      const { input } = await askModel('social-studio', { system: PROFILE_SYSTEM, content: [businessContext(String(project?.name ?? ''), String(project?.first_prompt ?? ''), files), pageWords(files) ? `Sentences on its pages: ${pageWords(files)}` : '', known].filter(Boolean).join('\n'), tool: PROFILE_TOOL })
      if (!input) return refuse(502, TRY_AGAIN)
      // Only a draft: the owner reads it and saves it.
      return NextResponse.json({ profile: cleanProfile(input) })
    }

    if (action === 'suggest') {
      const now = new Date()
      const done = await charged(admin, user.id, ESTIMATES.suggest, 'social-suggest', async () => {
        const { input, costUsd } = await askModel('social-studio', {
          system: suggestSystem(studio.profile!.language, studio.profile!.always), tool: SUGGEST_TOOL,
          content: suggestMessage(studio.profile!, now.toISOString().slice(0, 10), studio.cards.slice(-12).map(c => c.text), words(body?.about, 600)) + known,
        })
        const fresh = toCards(input, now, studio.profile!.always)
        return { value: fresh.length ? fresh : null, costUsd }
      })
      if (done === 'poor') return POOR(ESTIMATES.suggest.to)
      if (!done.value) return refuse(502, TRY_AGAIN)
      // Suggestions nobody approved make way for the new ones.
      studio.cards = cleanCards([...studio.cards.filter(c => c.status !== 'suggested' || c.job || c.media || c.photo), ...done.value])
      return (await save()) ? answer(done.credits) : refuse(500, TRY_AGAIN)
    }

    const done = await charged(admin, user.id, ESTIMATES.rewrite, 'social-rewrite', async () => {
      const { input, costUsd } = await askModel('social-studio', { system: rewriteSystem(studio.profile?.language ?? 'English', studio.profile?.always), content: rewriteMessage(studio.profile, card!, instruction), tool: REWRITE_TOOL })
      const r = (input ?? {}) as { text?: unknown; title?: unknown }
      const text = typeof r.text === 'string' ? fitTo(card!.network, obey(r.text, studio.profile?.always ?? '')) : ''
      return { value: text ? { text, title: words(r.title, 300) } : null, costUsd }
    })
    if (done === 'poor') return POOR(ESTIMATES.rewrite.to)
    if (!done.value) return refuse(502, TRY_AGAIN)
    card!.text = done.value.text
    if (done.value.title) card!.title = done.value.title
    // Changed words need a fresh yes.
    card!.status = 'suggested'
    return (await save()) ? answer(done.credits) : refuse(500, TRY_AGAIN)
  } catch (e) {
    console.error('[social-studio]', String(e).slice(0, 200))
    return refuse(502, TRY_AGAIN)
  }
}
