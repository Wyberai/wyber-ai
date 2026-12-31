// Gives the owner the private address of their app's safety-check page. 404 unless TRUST_PAGE_SECRET is set.
import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { trustOn, trustToken } from '@/lib/trust-link'

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (!trustOn()) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  const { id } = await params
  const db = await createClient()
  const { data: { user } } = await db.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const { data: project } = await db.from('projects').select('id').eq('id', id).eq('user_id', user.id).maybeSingle()
  if (!project) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  return NextResponse.json({ url: `${req.nextUrl.origin}/trust/${trustToken(id)}` })
}
