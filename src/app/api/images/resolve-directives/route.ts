import { rateLimitDb } from '@/lib/rate-limit-db'
import { NextRequest, NextResponse } from 'next/server'
import { createClient, createServiceClient } from '@/lib/supabase/server'
import { generateAndPersistImage, cachedImageUrl, billBuildImage, buildImageQuality } from '@/lib/generate-image-persist'

// Resolve {{wyber-image}} directives into REAL persisted image URLs for the
// live preview. Without this, previews showed gradient placeholders and users
// read them as broken — then burned edit credits trying to "fix" images that
// were waiting for publish. The preview now shows the same real images publish
// ships.
//
// Economics: generateAndPersistImage is idempotent (stable storage key per
// scope+prompt+ratio, cache-checked before calling OpenAI), so each unique
// image is generated ONCE (~$0.06) and every rebuild/publish after that reuses
// it for free — a cache HIT is always free, regardless of the project's free
// slot. The first real (cache-miss) generation for a project is free; every
// one after that is billed 1 credit via billBuildImage (see generate-image-
// persist.ts) — this used to be unconditionally free with no cap at all.
//
// Generation can take well over a minute per image when the provider is slow; they run in parallel, capped.
//
// Nobody pays for a picture they were not sent. The answer always goes out before the function's own time limit, with
// whatever is ready, and only the new pictures in that answer are charged. (Before 27 Dec 2026 each one was charged as it
// finished, so a slow batch ran into the limit and the person paid and got nothing.) One that finishes too late is in
// storage and comes free next time.
export const maxDuration = 120
/** No new picture is started after this, so the ones under way have time to finish. */
const START_BY_MS = 40_000
/** Answer by now with what there is, well inside maxDuration. */
const ANSWER_BY_MS = 100_000

// No practical cap on how many images a build may ask for (founder decision 23 Nov: image generation unlimited for now). They are made in small groups so the image provider is never hit with a burst.
const MAX_DIRECTIVES = 24
const GROUP_SIZE = 6

export async function POST(req: NextRequest) {
  const started = Date.now()
  try {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

    const limited = await rateLimitDb(`img-resolve:${user.id}`, 30, 10 * 60 * 1000)
    if (!limited.allowed) return NextResponse.json({ error: 'Too many image requests — try again in a few minutes.', reason: 'busy' }, { status: 429 })

    const { projectId, directives, cachedOnly } = await req.json()
    if (!projectId || !Array.isArray(directives) || directives.length === 0) {
      return NextResponse.json({ urls: {} })
    }
    // Project must belong to the caller (RLS-scoped read).
    const { data: project } = await supabase.from('projects').select('id').eq('id', projectId).single()
    if (!project) return NextResponse.json({ error: 'Project not found' }, { status: 404 })

    // Only look up pictures already made: nothing is generated and nothing is billed.
    if (cachedOnly === true) {
      const found = await Promise.all((directives.slice(0, MAX_DIRECTIVES) as { token: string; prompt: string; ratio: string }[])
        .map(async d => (d?.token && d?.prompt ? [d.token, await cachedImageUrl(createServiceClient(), d.prompt, d.ratio, projectId)] as const : null)))
      return NextResponse.json({ urls: Object.fromEntries(found.filter((f): f is readonly [string, string] => Boolean(f?.[1]))) })
    }

    // Said out loud, so the preview can tell the person why placeholders are showing instead of failing silently.
    if (!process.env.OPENAI_API_KEY) return NextResponse.json({ urls: {}, reason: 'not-configured' })

    const admin = createServiceClient()
    // Paying customers get top-of-the-line ('high') image quality; free-tier
    // build images stay 'medium' — the cheaper COGS default.
    const { data: profile } = await supabase.from('profiles').select('plan').eq('id', user.id).single()
    const quality = buildImageQuality(profile?.plan)
    const batch = directives.slice(0, MAX_DIRECTIVES) as { token: string; prompt: string; ratio: string }[]
    const wanted = batch.filter(d => d?.token && d?.prompt)
    const urls: Record<string, string> = {}
    // Pictures already made cost nothing and take no time: hand those over first.
    await Promise.all(wanted.map(async d => {
      const url = await cachedImageUrl(admin, d.prompt, d.ratio, projectId)
      if (url) urls[d.token] = url
    }))

    const queue = wanted.filter(d => !urls[d.token])
    const made: { token: string; url: string; charge: boolean }[] = []
    let unfinished = queue.length
    let closed = false
    const worker = async () => {
      while (!closed && Date.now() - started < START_BY_MS) {
        const d = queue.shift()
        if (!d) return
        try {
          // Scope = projectId, matching the publish path exactly, so preview and
          // publish share one cache entry per image.
          const { url, wasGenerated } = await generateAndPersistImage(admin, d.prompt, d.ratio, projectId, { quality })
          if (closed) return
          unfinished--
          if (url) made.push({ token: d.token, url, charge: wasGenerated })
        } catch (e) {
          unfinished--
          console.error('[img-resolve] generation failed:', d.prompt.slice(0, 60), e)
        }
      }
    }
    let timer: ReturnType<typeof setTimeout> | undefined
    await Promise.race([
      Promise.all(Array.from({ length: GROUP_SIZE }, worker)),
      new Promise<void>(done => { timer = setTimeout(done, Math.max(0, ANSWER_BY_MS - (Date.now() - started))) }),
    ])
    clearTimeout(timer)
    closed = true

    for (const m of made) {
      urls[m.token] = m.url
      if (m.charge) await billBuildImage(admin, user.id, projectId)
    }
    // 'unfinished' tells the editor to ask again for the rest.
    return NextResponse.json({ urls, ...(unfinished > 0 ? { reason: 'unfinished' } : {}) })
  } catch (err) {
    console.error('[img-resolve] error', err)
    return NextResponse.json({ error: String(err) }, { status: 500 })
  }
}
