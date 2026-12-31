// A Slack slash command: the person types an idea and sees, only themselves, a link that opens it, ready to build.
// Nothing is built or charged, no account is linked and nothing is stored. Off (404) until the signing secret is set.
import { NextRequest, NextResponse } from 'next/server'
import { createHmac, timingSafeEqual } from 'node:crypto'
import { chatReply } from '@/lib/build-link'

const same = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b))

export async function POST(req: NextRequest) {
  const secret = process.env.SLACK_SIGNING_SECRET
  if (!secret) return new NextResponse('Not found', { status: 404 })
  const body = await req.text()
  const at = req.headers.get('x-slack-request-timestamp') ?? ''
  // Signed requests older than five minutes are refused, so a captured one cannot be replayed later.
  if (!/^\d+$/.test(at) || Math.abs(Date.now() / 1000 - Number(at)) > 300) return new NextResponse('Forbidden', { status: 403 })
  const expected = `v0=${createHmac('sha256', secret).update(`v0:${at}:${body}`).digest('hex')}`
  if (!same(req.headers.get('x-slack-signature') ?? '', expected)) return new NextResponse('Forbidden', { status: 403 })

  return NextResponse.json({ response_type: 'ephemeral', text: chatReply(new URLSearchParams(body).get('text') ?? ''), unfurl_links: false })
}
