export const runtime = 'nodejs'
export const maxDuration = 120

import { NextRequest, NextResponse } from 'next/server'
import { createClient, createAdminClient } from '@/lib/supabase/server'
import { canEditProject } from '@/lib/project-access'
import { rateLimitDb } from '@/lib/rate-limit-db'
import { overAiAllowance } from '@/lib/ai-allowance'
import { GUESS_SYSTEM, GUESS_TOOL, MAX_COMPETITORS, cleanWatch, httpsUrl, nextCheck, type Watch } from '@/lib/social/competitors'
import { ESTIMATES } from '@/lib/social/pricing'
import { askModel } from '@/lib/social/spend'
import { keepFindings, pagePrint, research } from '@/lib/social/watch'
import { cleanProfile, socialStudioOffered } from '@/lib/social/studio'

// The competitor list for one project: load it, change it, guess who competes, look one up.

const refuse = (status: number, error: string) => NextResponse.json({ error }, { status })
const NOT_READY = 'Competitor watch is not set up yet.'
const TRY_AGAIN = 'Could not do that just now. Try again.'

export async function POST(req: NextRequest) {
  if (!socialStudioOffered()) return refuse(404, 'Not found')
  const { data: { user } } = await (await createClient()).auth.getUser()
  if (!user) return refuse(401, 'Sign in first')
  const body = ((await req.json().catch(() => null)) ?? {}) as Record<string, unknown>
  const projectId = typeof body.projectId === 'string' ? body.projectId : ''
  const admin = await createAdminClient()
  if (!projectId || !(await canEditProject(admin, user.id, projectId))) return refuse(404, 'Project not found')

  const read = async () => {
    const { data, error } = await admin.from('competitor_watch').select('data').eq('project_id', projectId).maybeSingle()
    if (error) throw new Error(error.message)
    return cleanWatch(data?.data)
  }
  const save = async (w: Watch, reschedule = false) => {
    const row = { project_id: projectId, data: w, updated_at: new Date().toISOString(), ...(reschedule ? { next_at: nextCheck(w.schedule, new Date()) } : {}) }
    const { error } = await admin.from('competitor_watch').upsert(row)
    if (error) throw new Error(error.message)
  }
  const profile = async () => {
    const { data } = await admin.from('social_studio').select('profile').eq('project_id', projectId).maybeSingle()
    return data?.profile ? cleanProfile(data.profile) : null
  }
  const answer = (w: Watch, extra: Record<string, unknown> = {}) =>
    NextResponse.json({ watch: { ...w, competitors: w.competitors.map(({ print: _p, ...c }) => c), owner: undefined }, estimate: ESTIMATES.research, ...extra })

  try {
    let watch: Watch
    try { watch = await read() } catch (e) { console.error('[competitors] read', String(e).slice(0, 200)); return refuse(503, NOT_READY) }
    const action = body.action
    const id = typeof body.id === 'string' ? body.id : ''
    if (action === 'load') return answer(watch)

    if (action === 'add') {
      const name = typeof body.name === 'string' ? body.name.replace(/\s+/g, ' ').trim().slice(0, 80) : ''
      if (!name) return refuse(400, 'Type their name.')
      if (watch.competitors.length >= MAX_COMPETITORS) return refuse(400, `You can watch up to ${MAX_COMPETITORS}. Remove one first.`)
      if (body.url && !httpsUrl(body.url)) return refuse(400, 'That website address does not look right.')
      watch.competitors.push({ id: crypto.randomUUID(), name, url: httpsUrl(body.url), findings: [], checkedAt: '', print: '' })
      await save(watch)
      return answer(watch)
    }
    if (action === 'removeCompetitor') {
      watch.competitors = watch.competitors.filter(c => c.id !== id)
      await save(watch)
      return answer(watch)
    }
    if (action === 'settings') {
      const next = cleanWatch({ ...watch, instructions: body.instructions, schedule: body.schedule, cap: body.cap })
      // Whoever switches the schedule on is the one who pays for it.
      next.owner = next.schedule === 'off' ? '' : user.id
      await save(next, true)
      return answer(next)
    }

    if (action !== 'guess' && action !== 'research') return refuse(400, 'Unknown action')
    const tooMany = await overAiAllowance(user.id)
    if (tooMany) return tooMany

    if (action === 'guess') {
      const p = await profile()
      if (!p?.sells) return refuse(400, 'Set up your business profile in Social media first, or type the names yourself.')
      if (!(await rateLimitDb(`competitor-guess:${projectId}`, 3, 86_400_000)).allowed) return refuse(429, 'That is plenty for today. Come back tomorrow.')
      const { input } = await askModel('competitor-watch', { system: GUESS_SYSTEM, content: `Sells: ${p.sells}\nArea: ${p.city || '(not said)'}\nCountry: ${p.country}`, tool: GUESS_TOOL })
      const names = (input as { names?: unknown })?.names
      return answer(watch, { guesses: Array.isArray(names) ? names.filter((n): n is string => typeof n === 'string').slice(0, 5).map(n => n.slice(0, 80)) : [] })
    }

    const target = watch.competitors.find(c => c.id === id)
    if (!target) return refuse(404, 'That competitor is no longer on your list.')
    if (!(await rateLimitDb(`competitor-research:${projectId}`, 20, 86_400_000)).allowed) return refuse(429, 'That is plenty for today. Come back tomorrow.')
    const [done, print] = await Promise.all([research(admin, user.id, await profile(), target, watch.instructions), pagePrint(target.url)])
    if (done === 'poor') return refuse(402, `Not enough credits. You need ${ESTIMATES.research.to} to start this.`)
    if (done.found === null) return refuse(502, TRY_AGAIN)
    // Read again, so changes made while we were looking are kept.
    const now = await read()
    const fresh = now.competitors.find(c => c.id === id)
    if (fresh) { keepFindings(fresh, done.found, print); await save(now) }
    return answer(now, { spent: done.credits, found: done.found.length })
  } catch (e) {
    console.error('[competitors]', String(e).slice(0, 200))
    return refuse(502, TRY_AGAIN)
  }
}
