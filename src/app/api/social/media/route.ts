export const runtime = 'nodejs'
export const maxDuration = 120

import { NextRequest, NextResponse } from 'next/server'
import { createClient, createAdminClient } from '@/lib/supabase/server'
import { canEditProject } from '@/lib/project-access'
import { rateLimitDb } from '@/lib/rate-limit-db'
import { checkVideo, startVideo, type Check, type ProviderId } from '@/lib/video-tools/providers'
import { mediaOn, mediaPrompt, priceList, priceOf, type MediaKind } from '@/lib/social/media'
import { connectionsOf, mediaTools, runMediaTool } from '@/lib/social/own-tools'
import { giveBack, take } from '@/lib/social/spend'
import { cleanCards, cleanProfile, forBrowser, socialStudioOffered, type Card } from '@/lib/social/studio'

// A picture or video for one post, made with our account (charged) or the owner's own tool (free here). Credits are taken
// before anything is made and given back if it fails.

const refuse = (status: number, error: string) => NextResponse.json({ error }, { status })
const GIVE_UP_AFTER = 30 * 60_000
const PHOTO = /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/=]+)$/
const MAX_PHOTO_BYTES = 3_000_000
const MAX_MEDIA_BYTES = 60_000_000
const PICTURE_WAIT_MS = 90_000
const TYPES: Record<string, string> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'video/mp4': 'mp4', 'video/webm': 'webm' }

export async function POST(req: NextRequest) {
  if (!socialStudioOffered()) return refuse(404, 'Not found')
  const { data: { user } } = await (await createClient()).auth.getUser()
  if (!user) return refuse(401, 'Sign in first')
  const body = ((await req.json().catch(() => null)) ?? {}) as Record<string, unknown>
  const projectId = typeof body.projectId === 'string' ? body.projectId : ''
  const cardId = typeof body.cardId === 'string' ? body.cardId : ''
  const action = body.action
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
  const answer = (s: { profile: unknown; cards: Card[] }) => NextResponse.json({ profile: s.profile, cards: forBrowser(s.cards) })
  const store = async (bytes: Buffer, type: string, name: string): Promise<string> => {
    const path = `${projectId}/social-${name}.${TYPES[type]}`
    const { error } = await admin.storage.from('project-assets').upload(path, bytes, { contentType: type, upsert: true })
    return error ? '' : admin.storage.from('project-assets').getPublicUrl(path).data.publicUrl
  }
  /** Keeps our own copy: the maker's address expires. */
  const keep = async (url: string, fallback: string, name: string): Promise<string> => {
    const res = await fetch(url).catch(() => null)
    if (!res?.ok || Number(res.headers.get('content-length') ?? 0) > MAX_MEDIA_BYTES) return ''
    const type = (res.headers.get('content-type') ?? '').split(';')[0]
    return store(Buffer.from(await res.arrayBuffer()), TYPES[type] ? type : fallback, name)
  }

  try {
    if (action === 'options') {
      const own = await connectionsOf(admin, user.id)
      const tools = await Promise.all(own.filter(c => !c.api).map(async c => ({ id: c.id, name: c.name, tools: await mediaTools(c).catch(() => []) })))
      return NextResponse.json({
        models: mediaOn() ? priceList() : [],
        own: [...own.filter(c => c.api).map(c => ({ id: c.id, name: `${c.name} (${c.api!.label})`, kind: 'api', models: c.api!.models })), ...tools.filter(t => t.tools.length).map(t => ({ id: t.id, name: t.name, kind: 'mcp', models: t.tools.map(x => x.name) }))],
      })
    }

    const studio = await read()
    const card = studio.cards.find(c => c.id === cardId)
    if (!card) return refuse(404, 'That post is no longer there.')

    if (action === 'remove') return answer(await update(c => { delete c.media }))
    if (action === 'removePhoto') return answer(await update(c => { delete c.photo }))

    if (action === 'photo') {
      const m = PHOTO.exec(typeof body.photo === 'string' ? body.photo : '')
      const bytes = m ? Buffer.from(m[2], 'base64') : null
      if (!m || !bytes || bytes.length > MAX_PHOTO_BYTES) return refuse(400, 'Use a PNG, JPG or WebP photo under 3 MB.')
      if (!(await rateLimitDb(`social-photo:${user.id}`, 30, 3_600_000)).allowed) return refuse(429, 'That is a lot at once. Try again in an hour.')
      const url = await store(bytes, `image/${m[1]}`, `photo-${cardId}-${Date.now()}`)
      return url ? answer(await update(c => { c.photo = url })) : refuse(500, 'The photo could not be saved.')
    }

    if (action === 'check') {
      const job = card.job
      if (!job) return answer(studio)
      const cut = job.handle.indexOf('|')
      const [payer, handle] = [job.handle.slice(0, cut), job.handle.slice(cut + 1)]
      let state: Check
      if (job.via) {
        const own = (await connectionsOf(admin, payer)).find(c => c.id === job.via)
        state = own?.api ? await checkVideo(own.api.id, own.token, handle) : { state: 'failed', reason: 'That saved key is no longer there.' }
      } else state = await checkVideo('fal', process.env.FAL_KEY ?? '', handle)
      if (state.state === 'running' && Date.now() - Date.parse(job.at) > GIVE_UP_AFTER) state = { state: 'failed', reason: 'It took too long.' }
      if (state.state === 'running') return answer(studio)
      // Only the first caller to see the job finish settles it, so nothing is refunded or stored twice.
      if (!(await rateLimitDb(`social-video-done:${projectId}:${cardId}:${job.at}`, 1, 86_400_000)).allowed) return answer(await read())
      const url = state.state === 'done' ? await keep(state.url, 'video/mp4', `${cardId}-${Date.parse(job.at)}`) : ''
      if (!url) await giveBack(admin, payer, job.credits)
      const saved = await update(c => { delete c.job; if (url) c.media = url })
      return url ? answer(saved) : refuse(502, job.credits ? `The video could not be made, so your ${job.credits} credits are back.` : 'Your tool could not make the video.')
    }

    if (action !== 'picture' && action !== 'video') return refuse(400, 'Unknown action')
    const kind: MediaKind = action
    if (card.job) return refuse(409, 'A video for this post is still being made.')
    if (!(await rateLimitDb(`social-media:${user.id}`, kind === 'picture' ? 30 : 20, 3_600_000)).allowed) return refuse(429, 'That is a lot at once. Try again in an hour.')
    const instruction = typeof body.instruction === 'string' ? body.instruction.replace(/\s+/g, ' ').trim().slice(0, 600) : ''

    // The owner's own tool: their words and ours, their bill.
    if (typeof body.own === 'string' && body.own) {
      const own = (await connectionsOf(admin, user.id)).find(c => c.id === body.own)
      if (!own) return refuse(404, 'That connection is no longer there.')
      const prompt = mediaPrompt(kind, studio.profile, card, instruction, false)
      const pick = typeof body.model === 'string' ? body.model : ''
      if (own.api) {
        if (kind !== 'video') return refuse(400, 'That connection makes videos.')
        const started = await startVideo(own.api.id as ProviderId, own.token, pick || own.api.defaultModel, prompt)
        if ('error' in started) return refuse(502, started.error)
        return answer(await update(c => { c.job = { handle: `${user.id}|${started.handle}`, credits: 0, at: new Date().toISOString(), via: own.id } }))
      }
      const made = await runMediaTool(own, pick, prompt).catch(e => { console.error('[social-media] own tool', String(e).slice(0, 200)); return null })
      if (!made) return refuse(502, 'Your tool did not send back a picture or video.')
      // Shown from where their tool put it, if it cannot be copied.
      const url = (await keep(made, kind === 'picture' ? 'image/png' : 'video/mp4', `${cardId}-${Date.now()}`)) || made
      return answer(await update(c => { c.media = url }))
    }

    if (!mediaOn()) return refuse(400, 'Pictures and videos are not switched on yet.')
    const priced = priceOf(kind, body, !!card.photo)
    if ('error' in priced) return refuse(400, priced.error)
    const { model, credits, seconds, sound } = priced
    const photo = card.photo ?? ''
    const falModel = photo ? model.fromPhoto! : model.fromText
    const prompt = mediaPrompt(kind, studio.profile, card, instruction, !!photo)
    if (!(await take(admin, user.id, credits, `social-${kind}`))) return refuse(402, `Not enough credits. This needs ${credits}.`)

    let settled = false
    try {
      const started = await startVideo('fal', process.env.FAL_KEY!, falModel, prompt, fetch, model.input({ prompt, seconds, sound, photo }))
      if ('error' in started) {
        console.error('[social-media] refused', started.error)
        return refuse(502, `It could not be started, so you were not charged.`)
      }
      if (kind === 'video') {
        // Who paid is kept with the job, so a refund reaches them even if a teammate is the one watching.
        const saved = await update(c => { c.job = { handle: `${user.id}|${started.handle}`, credits, at: new Date().toISOString() } })
        settled = true
        return answer(saved)
      }
      let state: Check = { state: 'running' }
      for (const until = Date.now() + PICTURE_WAIT_MS; state.state === 'running' && Date.now() < until;) {
        await new Promise(r => setTimeout(r, 1500))
        state = await checkVideo('fal', process.env.FAL_KEY!, started.handle)
      }
      const url = state.state === 'done' ? await keep(state.url, 'image/jpeg', `${cardId}-${Date.now()}`) : ''
      if (!url) return refuse(502, 'The picture could not be made, so you were not charged.')
      const saved = await update(c => { c.media = url })
      settled = true
      return answer(saved)
    } finally {
      if (!settled) await giveBack(admin, user.id, credits)
    }
  } catch (e) {
    console.error('[social-media]', String(e).slice(0, 200))
    return refuse(500, 'Could not do that just now. Try again.')
  }
}
