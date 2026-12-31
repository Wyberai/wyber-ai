// Something the person adds while a build is running. The build picks it up between two of its steps.
// Off unless NEXT_PUBLIC_STEER=on. Needs migration 20261231120000_build_notes.
import type { SupabaseClient } from '@supabase/supabase-js'

export const steerOn = () => process.env.NEXT_PUBLIC_STEER === 'on'

export const noteText = (note: string) => `[ADDED BY THE PERSON WHILE YOU WORK] ${note}\nTake this into account from here on. Keep what is already done unless this says otherwise.`

/** Marks the waiting notes as taken and returns them. Never throws: a build does not fail over a note. */
export async function takeNotes(db: SupabaseClient, userId: string, turnId: unknown): Promise<string[]> {
  if (!steerOn() || typeof turnId !== 'string') return []
  try {
    const { data } = await db.from('build_notes').update({ taken: true }).eq('turn_id', turnId).eq('user_id', userId).eq('taken', false).select('note')
    return (data ?? []).map(r => String((r as { note: unknown }).note))
  } catch {
    return []
  }
}
