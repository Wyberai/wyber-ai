import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { createAnthropic } from '@/lib/ai-usage'
import { CODE_MODEL } from '@/lib/models'
import { rateLimitDb } from '@/lib/rate-limit-db'
import { cleanTable, MAX_PHOTOS, READ_SYSTEM, READ_TOOL, registerPhotoOffered } from '@/lib/register/table'

export const maxDuration = 120

// Reads photos of a paper register into a table. The photos go to the model and are not stored anywhere.
// No credits are taken yet: the price is the founder's call before NEXT_PUBLIC_REGISTER_PHOTO is switched on for everyone.

const TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const
const MAX_PHOTO_CHARS = 1_400_000
const refuse = (status: number, error: string) => NextResponse.json({ error }, { status })

export async function POST(req: NextRequest) {
  if (!registerPhotoOffered()) return refuse(404, 'Not found')
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return refuse(401, 'Sign in first')

  const body = (await req.json().catch(() => null)) as { photos?: unknown } | null
  const photos = Array.isArray(body?.photos) ? body.photos : []
  if (!photos.length || photos.length > MAX_PHOTOS) return refuse(400, `Add 1 to ${MAX_PHOTOS} photos.`)
  const images = []
  for (const p of photos) {
    const m = typeof p === 'string' && p.length <= MAX_PHOTO_CHARS ? /^data:([a-z/]+);base64,([A-Za-z0-9+/]+=*)$/.exec(p) : null
    const type = TYPES.find(t => t === m?.[1])
    if (!m || !type) return refuse(400, 'Those photos could not be used. Use JPG or PNG.')
    images.push({ type: 'image' as const, source: { type: 'base64' as const, media_type: type, data: m[2] } })
  }
  if (!(await rateLimitDb(`register-read:${user.id}`, 5, 86_400_000)).allowed) return refuse(429, 'You have read 5 registers today. Try again tomorrow.')

  try {
    const res = await createAnthropic('register/read').messages.create({
      model: CODE_MODEL,
      max_tokens: 16000,
      system: READ_SYSTEM,
      tools: [READ_TOOL],
      messages: [{ role: 'user', content: [...images, { type: 'text', text: 'Read this register and call report_register.' }] }],
    })
    if (res.stop_reason === 'max_tokens') return refuse(422, 'That is too much for one go. Try fewer pages.')
    const block = res.content.find(b => b.type === 'tool_use')
    const table = cleanTable(block && 'input' in block ? block.input : null)
    if (!table) return refuse(422, 'No list could be read from those photos. Take them straight on, in good light.')
    return NextResponse.json({ table })
  } catch (e) {
    console.error('[register-read]', e)
    return refuse(502, 'Reading failed. Try again.')
  }
}
