// Telegram messages to the WyberAi bot: the person sends an idea and gets back a link that opens it, ready to build.
// Nothing is built or charged here, no account is linked and the message is not stored. Off (404) until both the bot
// token and the webhook secret are set. Set the webhook with Telegram's setWebhook, passing secret_token.
import { NextRequest, NextResponse } from 'next/server'
import { timingSafeEqual } from 'node:crypto'
import { chatReply } from '@/lib/build-link'

const same = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b))

export async function POST(req: NextRequest) {
  const token = process.env.TELEGRAM_BOT_TOKEN, secret = process.env.TELEGRAM_WEBHOOK_SECRET
  if (!token || !secret) return new NextResponse('Not found', { status: 404 })
  if (!same(req.headers.get('x-telegram-bot-api-secret-token') ?? '', secret)) return new NextResponse('Forbidden', { status: 403 })

  const update = await req.json().catch(() => null) as { message?: { text?: string; chat?: { id?: number; type?: string } } } | null
  const chat = update?.message?.chat
  // One to one only: in a group the bot would answer everyone's chatter.
  if (!chat?.id || chat.type !== 'private') return NextResponse.json({ ok: true })

  const reply = chatReply(update?.message?.text ?? '')

  // Telegram resends an update that is not answered with 200, so a failed send is logged and accepted.
  await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ chat_id: chat.id, text: reply, link_preview_options: { is_disabled: true } }),
    signal: AbortSignal.timeout(8000),
  }).catch(() => console.warn('[telegram] the reply could not be sent'))
  return NextResponse.json({ ok: true })
}
