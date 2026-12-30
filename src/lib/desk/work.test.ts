import { describe, it, expect } from 'vitest'
import { callQueue, numbers, shareOut, type QueueLead, type WorkRow } from './work'
import { planMove, type DeskLead, type DeskUser } from './rules'

const now = new Date(2026, 11, 29, 12, 0)
const at = (day: number, hour: number) => new Date(2026, 11, day, hour).toISOString()
const lead = (id: string, extra: Partial<QueueLead> = {}): QueueLead => ({ id, stage: 'new', tags: [], phone: '+971500000000', next_action_at: null, tries: 0, ...extra })

describe('sharing out', () => {
  it('deals one at a time and copes with nobody', () => {
    expect(shareOut([1, 2, 3, 4, 5], ['a', 'b']).map(s => s.items)).toEqual([[1, 3, 5], [2, 4]])
    expect(shareOut([1], [])).toEqual([])
  })
})

describe('call queue', () => {
  it('puts late promises first, then today, then new people, and leaves out the rest', () => {
    const q = callQueue([
      lead('new'),
      lead('today', { tries: 1, next_action_at: at(29, 17) }),
      lead('late', { tries: 2, next_action_at: at(28, 9) }),
      lead('tomorrow', { next_action_at: at(30, 9) }),
      lead('called-no-date', { tries: 3 }),
      lead('dnc', { tags: ['do-not-contact'] }),
      lead('lost', { stage: 'lost' }),
      lead('no-phone', { phone: null }),
    ], now)
    expect(q.map(l => [l.id, l.why])).toEqual([['late', 'overdue'], ['today', 'today'], ['new', 'new']])
  })
})

describe('numbers', () => {
  const row = (extra: Partial<WorkRow>): WorkRow => ({ by: 'riya@example.com', kind: 'call', created_at: at(29, 9), outcome: 'no_answer', duration_min: null, contact_id: '1', booked: false, ...extra })
  it('counts calls, people, connects, minutes and each meeting once, from the chosen day', () => {
    const [riya, arjun] = numbers([
      row({}),
      row({ outcome: 'connected', duration_min: 6, booked: true }),
      row({ kind: 'system', booked: true }),
      row({ contact_id: '2' }),
      row({ created_at: at(20, 9), outcome: 'connected' }),
    ], ['riya@example.com', 'arjun@example.com'], new Date(2026, 11, 29))
    expect(riya).toMatchObject({ calls: 3, people: 2, connected: 1, connectRate: 33, minutes: 6, meetings: 1 })
    expect(arjun).toMatchObject({ email: 'arjun@example.com', calls: 0, connectRate: 0 })
  })
})

describe('moving on the board', () => {
  const deal = (stage: DeskLead['stage']) => ({ stage, value_usd: 0 } as DeskLead)
  const sdr: DeskUser = { email: 'riya@example.com', name: 'Riya', role: 'sdr' }
  const boss: DeskUser = { ...sdr, role: 'lead' }
  it('keeps an SDR to their stages and away from deal values', () => {
    expect(planMove(deal('replied'), { stage: 'meeting_booked' }, sdr)).toMatchObject({ ok: true, summary: 'Stage: Replied → Meeting booked' })
    expect(planMove(deal('meeting_booked'), { stage: 'won' }, sdr).ok).toBe(false)
    expect(planMove(deal('proposal'), { stage: 'new' }, sdr).ok).toBe(false)
    expect(planMove(deal('met'), { value_usd: 5000 }, sdr).ok).toBe(false)
  })
  it('lets a team lead close a deal with a value, and refuses nonsense', () => {
    expect(planMove(deal('proposal'), { stage: 'won', value_usd: 12000 }, boss)).toMatchObject({ ok: true, patch: { stage: 'won', value_usd: 12000 } })
    expect(planMove(deal('new'), { stage: 'sold' }, boss).ok).toBe(false)
    expect(planMove(deal('new'), { value_usd: -1 }, boss).ok).toBe(false)
    expect(planMove(deal('new'), { stage: 'new' }, boss).ok).toBe(false)
  })
})
