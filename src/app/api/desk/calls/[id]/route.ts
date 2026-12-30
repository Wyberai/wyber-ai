import { NextRequest, NextResponse } from 'next/server'
import { getDesk, isId } from '@/lib/desk/server'
import { seesAll } from '@/lib/desk/rules'
import { recording } from '@/lib/desk/twilio'
import { plivoRecording } from '@/lib/desk/plivo'

/** A call's recording, for a team lead or admin to listen to. The file stays with Twilio. */
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { user, admin } = await getDesk()
  if (!user || !seesAll(user)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const id = (await params).id
  const call = isId(id) ? (await admin.from('desk_calls').select('recording_sid, recording_url').eq('id', id).maybeSingle()).data as { recording_sid: string | null; recording_url: string | null } | null : null
  if (!call?.recording_sid) return NextResponse.json({ error: 'No recording' }, { status: 404 })
  const r = call.recording_url ? await plivoRecording(call.recording_url) : await recording(call.recording_sid)
  if (!r?.ok) return NextResponse.json({ error: 'The phone provider did not return the recording. It may have been deleted on their side.' }, { status: 502 })
  return new Response(r.body, { headers: { 'content-type': 'audio/mpeg', 'cache-control': 'private, no-store' } })
}
