import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient, createClient } from '@/lib/supabase/server'
import { HOLIDAY_DEVICE_COOKIE, claimantFrom, freeFirstBuildAvailable } from '@/lib/offers/holiday-server'

/** Whether this person's next first build is free. Also gives the browser the id that limits the offer to one per device. */
export async function GET(req: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ free: false })
  const admin = await createAdminClient()
  const res = NextResponse.json({ free: await freeFirstBuildAvailable(admin, claimantFrom(user, req), req.nextUrl.searchParams.get('projectId')) })
  if (!req.cookies.get(HOLIDAY_DEVICE_COOKIE)) {
    res.cookies.set(HOLIDAY_DEVICE_COOKIE, crypto.randomUUID(), { httpOnly: true, secure: true, sameSite: 'lax', maxAge: 60 * 24 * 3600, path: '/' })
  }
  return res
}
