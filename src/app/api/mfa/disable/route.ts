import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { disableMfa } from '@/lib/mfa/recovery'
import { needsSecondStep } from '@/lib/mfa/step'

// Clear our 2FA bookkeeping (recovery codes + mfa_enabled flag). Called by the
// settings panel after the user removes their last authenticator factor.
export async function POST() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  // A password alone must not be enough to switch the second step off.
  if (await needsSecondStep(supabase)) return NextResponse.json({ error: 'Confirm with your authenticator first.' }, { status: 403 })
  await disableMfa(user.id)
  return NextResponse.json({ ok: true })
}
