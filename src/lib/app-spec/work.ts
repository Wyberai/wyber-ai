// Which working screen an app opens on. It follows the job, so a workshop's job cards, a clinic's appointments and a
// shop's unpaid bills do not all look like the same app. Falls back to a directory when the data cannot carry the screen.

import type { AppEntity, AppIntentId } from './types'

export type AppWork = 'board' | 'agenda' | 'ledger' | 'log' | 'directory'

export const dateFieldOf = (entity: AppEntity): string => entity.due || entity.fields.find(f => f.type === 'date')?.id || ''

const stages = (e: AppEntity): number => (e.status ? e.fields.find(f => f.id === e.status)?.options?.length ?? 0 : 0)

const NEEDS: Record<AppIntentId, { work: AppWork; fits: (e: AppEntity) => boolean } | null> = {
  pipeline: { work: 'board', fits: e => stages(e) >= 3 },
  booking: { work: 'agenda', fits: e => Boolean(dateFieldOf(e)) },
  billing: { work: 'ledger', fits: e => Boolean(e.amount) },
  tracker: { work: 'log', fits: e => Boolean(dateFieldOf(e)) },
  register: null,
}

/** The screen, and the list it works on. The first list that can carry the screen wins. */
export function workFor(intent: AppIntentId, entities: AppEntity[]): { work: AppWork; focus: string } {
  const need = NEEDS[intent]
  const focus = need ? entities.find(need.fits) : undefined
  return need && focus ? { work: need.work, focus: focus.id } : { work: 'directory', focus: entities[0]?.id ?? '' }
}
