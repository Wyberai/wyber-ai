export const runtime = 'nodejs'
export const maxDuration = 120

import { NextRequest, NextResponse } from 'next/server'
import { createClient, createAdminClient } from '@/lib/supabase/server'
import { canEditProject } from '@/lib/project-access'
import { rateLimitDb } from '@/lib/rate-limit-db'
import { generateImageB64, imageKey, persistImage } from '@/lib/generate-image-persist'
import { checkVideo, startVideo } from '@/lib/video-tools/providers'
import { VIDEO_INPUT, VIDEO_MODEL, picturePrompt, pictureCredits, videoCredits, videoPrompt } from '@/lib/social/media'
import { cleanCards, cleanProfile, forBrowser, socialStudioOffered, type Card } from '@/lib/social/studio'

// A picture or video for one post. Credits are taken before anything is made and given back if it fails.

const refuse = (status: number, error: string) => NextResponse.json({ error }, { status })
const GIVE_UP_AFTER = 30 * 60_000

export async function POST(req: NextRequest) {
  if (!socialStudioOffered()) return refuse(404, 'Not found')
  const { data: { user } } = await (await createClient()).auth.getUser()
  if (!user) return refuse(401, 'Sign in first')
  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null
  const projectId = typeof body?.projectId === 'string' ? body.projectId : ''
  const cardId = typeof body?.cardId === 'string' ? body.cardId : ''
  const action = body?.action
  const admin = await createAdminClient()
  if (!projectId || !(await canEditProject(admin, user.id, projectId))) return refuse(404, 'Project not found')

  const read = async () => {
    const { data, error } = await admin.from('social_studio').select('profile, cards').eq('project_id', projectId).maybeSingle()
    if (error) throw new Error(error.message)
    return { profile: data?.profile ? cleanProfile(data.profile) : null, cards: cleanCards(data?.cards) }
  }
  /** Reads again before writing, so edits made while something was being made are kept. */
  const update = async (change: (c: Card) => void) => {
    const now = await read()
    const card = now.cards.find(c => c.id === cardId)
    if (!card) throw new Error('card gone')
    change(card)
    const { error } = await admin.from('social_studio').update({ cards: now.cards, updated_at: new Date().toISOString() }).eq('project_id', projectId)
    if (error) throw new Error(error.message)
    return now
  }
  const answer = (s: { profile: unknown; cards: Card[] }) => NextResponse.json({ profile: s.profile, cards: forBrowser(s.cards), prices: { picture: pictureCredits(), video: videoCredits() } })

  const take = async (amount: number) => {
    const { data } = await admin.rpc('deduct_credits', { p_user_id: user.id, p_amount: amount })
    if (data?.new_credits === undefined) return false
    await admin.from('credit_usage').insert({ user_id: user.id, amount, reason: 'social-media', credits_before: data.new_credits + amount, credits_after: data.new_credits })
    return true
  }
  const giveBack = async (userId: string, amount: number) => {
    const { error } = await admin.rpc('adjust_credits', { p_user_id: userId, p_delta: amount })
    if (error) console.error('[social-media] refund failed', userId, amount, error.message)
  }

  try {
    const studio = await read()
    const card = studio.cards.find(c => c.id === cardId)
    if (!card) return refuse(404, 'That post is no longer there.')

    if (action === 'remove') return answer(await update(c => { delete c.media }))

    if (action === 'check') {
      const job = card.job
      if (!job) return answer(studio)
      const [payer, handle] = [job.handle.slice(0, job.handle.indexOf('|')), job.handle.slice(job.handle.indexOf('|') + 1)]
      let state = await checkVideo('fal', process.env.FAL_KEY ?? '', handle)
      if (state.state === 'running' && Date.now() - Date.parse(job.at) > GIVE_UP_AFTER) state = { state: 'failed', reason: 'It took too long.' }
      if (state.state === 'running') return answer(studio)
      // Only the first caller to see the job finish settles it, so nothing is refunded or stored twice.
      if (!(await rateLimitDb(`social-video-done:${projectId}:${cardId}:${job.at}`, 1, 86_400_000)).allowed) return answer(await read())
      let url = ''
      if (state.state === 'done') {
        const res = await fetch(state.url).catch(() => null)
        if (res?.ok) {
          const path = `${projectId}/social-${cardId}-${Date.parse(job.at)}.mp4`
          const { error } = await admin.storage.from('project-assets').upload(path, Buffer.from(await res.arrayBuffer()), { contentType: 'video/mp4', upsert: true })
          if (!error) url = admin.storage.from('project-assets').getPublicUrl(path).data.publicUrl
        }
      }
      if (!url) await giveBack(payer, job.credits)
      const saved = await update(c => { delete c.job; if (url) c.media = url })
      return url ? answer(saved) : refuse(502, `The video could not be made, so your ${job.credits} credits are back.`)
    }

    if (action !== 'picture' && action !== 'video') return refuse(400, 'Unknown action')
    if (card.job) return refuse(409, 'A video for this post is still being made.')
    const cost = action === 'picture' ? pictureCredits() : videoCredits()
    if (cost === null) return refuse(400, 'Video is not switched on yet.')
    if (!(await rateLimitDb(`social-media:${user.id}`, action === 'picture' ? 30 : 20, 3_600_000)).allowed) return refuse(429, 'That is a lot at once. Try again in an hour.')
    if (!(await take(cost))) return refuse(402, `Not enough credits. This needs ${cost}.`)

    let settled = false
    try {
      if (action === 'picture') {
        const prompt = picturePrompt(studio.profile, card)
        const b64 = await generateImageB64(prompt, '1024x1024')
        const url = b64 ? await persistImage(admin, b64, imageKey(user.id, prompt, '1024x1024', `social-${Date.now()}`)) : null
        if (!url) return refuse(502, 'The picture could not be made, so you were not charged.')
        const saved = await update(c => { c.media = url })
        settled = true
        return answer(saved)
      }
      const started = await startVideo('fal', process.env.FAL_KEY!, VIDEO_MODEL, videoPrompt(studio.profile, card), fetch, VIDEO_INPUT)
      if ('error' in started) {
        console.error('[social-media] video refused', started.error)
        return refuse(502, 'The video could not be started, so you were not charged.')
      }
      // Who paid is kept with the job, so a refund reaches them even if a teammate is the one watching.
      const saved = await update(c => { c.job = { handle: `${user.id}|${started.handle}`, credits: cost, at: new Date().toISOString() } })
      settled = true
      return answer(saved)
    } finally {
      if (!settled) await giveBack(user.id, cost)
    }
  } catch (e) {
    console.error('[social-media]', String(e).slice(0, 200))
    return refuse(500, 'Could not do that just now. Try again.')
  }
}
