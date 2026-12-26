import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/server'
import { canEditProject } from '@/lib/project-access'
import { notify } from '@/lib/push'
import { cleanWatch, nextCheck } from '@/lib/social/competitors'
import { ESTIMATES } from '@/lib/social/pricing'
import { keepFindings, pagePrint, research } from '@/lib/social/watch'
import { cleanCards, cleanProfile, socialStudioOffered } from '@/lib/social/studio'

// Once a day (vercel.json). Looks up the competitors whose turn has come, within each owner's monthly limit, and tells the
// owner only when there is something new. Also reminds them of approved posts they meant to publish today.
export const maxDuration = 300

const PER_RUN = 25
/** A page that has not changed is still looked up again after this long: offers and reviews live elsewhere too. */
const STALE_MS = 28 * 86_400_000

export async function GET(req: NextRequest) {
  if (!process.env.CRON_SECRET || req.headers.get('authorization') !== `Bearer ${process.env.CRON_SECRET}`) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!socialStudioOffered()) return NextResponse.json({ skipped: true })
  const admin = await createAdminClient()
  const now = new Date()
  const started = Date.now()
  const out = { looked: 0, unchanged: 0, told: 0, reminded: 0, outOfCredits: 0 }
  const nameOf = async (projectId: string) => (await admin.from('projects').select('name, user_id').eq('id', projectId).maybeSingle()).data as { name: string | null; user_id: string } | null

  const { data: due } = await admin.from('competitor_watch').select('project_id, data').lte('next_at', now.toISOString()).order('next_at').limit(PER_RUN)
  for (const row of due ?? []) {
    // Stop in good time; the rest are still due and come first next run.
    if (Date.now() - started > 220_000) break
    const projectId = row.project_id as string
    const w = cleanWatch(row.data, now)
    let news = 0
    if (w.schedule !== 'off' && w.owner && (await canEditProject(admin, w.owner, projectId))) {
      const studio = await admin.from('social_studio').select('profile').eq('project_id', projectId).maybeSingle()
      const profile = studio.data?.profile ? cleanProfile(studio.data.profile) : null
      for (const c of w.competitors) {
        if (w.spent + ESTIMATES.research.to > w.cap || Date.now() - started > 220_000) break
        const print = await pagePrint(c.url)
        if (print && print === c.print && now.getTime() - Date.parse(c.checkedAt) < STALE_MS) { out.unchanged++; continue }
        const done = await research(admin, w.owner, profile, c, w.instructions, now).catch(e => { console.error('[competitor-watch]', String(e).slice(0, 200)); return null })
        if (done === 'poor') { out.outOfCredits++; break }
        if (!done || done.found === null) continue
        out.looked++
        w.spent += done.credits
        news += done.found.length
        keepFindings(c, done.found, print, now)
      }
    }
    // Read again, so what the owner changed while we were looking is kept: only what we found and spent is carried over.
    const latest = await admin.from('competitor_watch').select('data').eq('project_id', projectId).maybeSingle()
    const keep = latest.data ? cleanWatch(latest.data.data, now) : w
    keep.spent = w.spent
    keep.competitors = keep.competitors.map(c => {
      const looked = w.competitors.find(x => x.id === c.id)
      return looked ? { ...c, findings: looked.findings, checkedAt: looked.checkedAt, print: looked.print } : c
    })
    await admin.from('competitor_watch').update({ data: keep, next_at: nextCheck(keep.schedule, now), updated_at: now.toISOString() }).eq('project_id', projectId)
    if (news) {
      const p = await nameOf(projectId)
      await notify(admin, w.owner, 'competitor_news', { projectId, projectName: p?.name ?? null, count: news })
      out.told++
    }
  }

  const today = now.toISOString().slice(0, 10)
  const { data: boards } = await admin.from('social_studio').select('project_id, cards').contains('cards', JSON.stringify([{ status: 'approved', due: today }])).limit(200)
  for (const b of boards ?? []) {
    const count = cleanCards(b.cards).filter(c => c.status === 'approved' && c.due === today).length
    const p = count ? await nameOf(b.project_id as string) : null
    if (!p) continue
    await notify(admin, p.user_id, 'post_due', { projectId: b.project_id, projectName: p.name, count })
    out.reminded++
  }
  return NextResponse.json(out)
}
