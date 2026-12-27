import { NextRequest, NextResponse } from 'next/server'
import { createClient, createServiceClient } from '@/lib/supabase/server'
import { cleanContent, fullMemoryOn } from '@/lib/memory/book'
import { isLang } from '@/lib/welcome/copy'
import { WELCOME_PREFIXES, cleanAnswers, memoryFacts, newWelcomeOn } from '@/lib/welcome/plan'

// Puts the welcome answers into the person's memory, where they can read, correct or delete them.
export async function POST(req: NextRequest) {
  if (!newWelcomeOn()) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  const { data: { user } } = await (await createClient()).auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const body = await req.json().catch(() => null)
  const facts = memoryFacts(cleanAnswers(body?.answers), isLang(body?.lang) ? body.lang : 'en')
  if (!fullMemoryOn() || !facts.length) return NextResponse.json({ ok: true, remembered: 0 })
  const db = createServiceClient()
  // Answering again replaces the earlier answers, not anything else remembered.
  for (const prefix of WELCOME_PREFIXES) await db.from('memory_items').delete().eq('user_id', user.id).is('project_id', null).like('content', `${prefix}%`)
  const { error } = await db.from('memory_items').insert(facts.map(f => ({ user_id: user.id, project_id: null, kind: f.kind, content: cleanContent(f.content) })))
  return NextResponse.json({ ok: !error, remembered: error ? 0 : facts.length })
}
