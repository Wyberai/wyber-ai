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
// Generation can take 10-25s per image; they run in parallel, capped.
export const maxDuration = 120

// No practical cap on how many images a build may ask for (founder decision 23 Nov: image generation unlimited for now). They are made in small groups so the image provider is never hit with a burst.
const MAX_DIRECTIVES = 24
const GROUP_SIZE = 6

export async function POST(req: NextRequest) {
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
    const one = async (d: { token: string; prompt: string; ratio: string }) => {
      if (!d?.token || !d?.prompt) return null
      try {
        // Scope = projectId, matching the publish path exactly, so preview and
        // publish share one cache entry per image.
        const { url, wasGenerated } = await generateAndPersistImage(admin, d.prompt, d.ratio, projectId, { quality })
        if (wasGenerated) await billBuildImage(admin, user.id, projectId)
        return url ? ([d.token, url] as const) : null
      } catch (e) {
        console.error('[img-resolve] generation failed:', d.prompt.slice(0, 60), e)
        return null
      }
    }
    const results: Awaited<ReturnType<typeof one>>[] = []
    for (let i = 0; i < batch.length; i += GROUP_SIZE) results.push(...(await Promise.all(batch.slice(i, i + GROUP_SIZE).map(one))))

    const urls: Record<string, string> = {}
    for (const r of results) if (r) urls[r[0]] = r[1]
    return NextResponse.json({ urls })
  } catch (err) {
    console.error('[img-resolve] error', err)
    return NextResponse.json({ error: String(err) }, { status: 500 })
  }
}
