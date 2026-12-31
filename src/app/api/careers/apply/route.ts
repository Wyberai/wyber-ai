// The public careers form. Each application is emailed to hello@wyberai.com with the CV attached; nothing is stored in
// the database, and applicants are never put into the sales desk. If the email cannot be sent the applicant is told.
import { NextResponse, type NextRequest } from 'next/server'
import { rateLimitDb } from '@/lib/rate-limit-db'
import { sendCareerApplication } from '@/lib/email'
import { readApplication } from '@/lib/careers/application'

export const maxDuration = 60

export async function POST(req: NextRequest) {
  const form = await req.formData().catch(() => null)
  if (!form) return NextResponse.json({ error: 'Bad request' }, { status: 400 })
  // Honeypot: the field is hidden, so only a bot fills it.
  if (String(form.get('website') ?? '').trim()) return NextResponse.json({ ok: true })

  const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown'
  if (!(await rateLimitDb(`careers:${ip}`, 5, 10 * 60_000)).allowed) {
    return NextResponse.json({ error: 'Too many tries. Please wait a few minutes.' }, { status: 429 })
  }
  const read = await readApplication(form)
  if (!read.ok) return NextResponse.json({ error: read.error }, { status: 400 })

  try {
    await sendCareerApplication(read.application)
  } catch (err) {
    console.error('[careers] email failed:', err instanceof Error ? err.message : err)
    return NextResponse.json({ error: 'We could not receive your application. Please email your CV to hello@wyberai.com.' }, { status: 502 })
  }
  return NextResponse.json({ ok: true })
}
