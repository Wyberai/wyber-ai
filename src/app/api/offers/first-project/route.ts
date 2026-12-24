import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient, createClient } from '@/lib/supabase/server'
import { freeFirstBuildAvailable } from '@/lib/offers/holiday-server'

/** Whether this person's next first build is free. The editor and dashboard use it to show the right price. */
export async function GET(req: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ free: false })
  const admin = await createAdminClient()
  const free = await freeFirstBuildAvailable(admin, user.id, req.nextUrl.searchParams.get('projectId'))
  return NextResponse.json({ free })
}
