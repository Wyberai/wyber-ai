// Deciding whether an email may go, and starting or stopping it in Continuum. Everything here errs towards not sending.

import { createHash } from 'crypto'
import { mayNotEmail, normalizeEmail } from '@/lib/crm/contact'
import { doNotCall, type DeskLead, type DeskUser } from './rules'
import { fill, PLAY, PLAYS, readSteps, stepContent, varsFor, type Mode, type Play, type Step } from './plays'
import { continuum, continuumReady, mailboxes, replies, verifyAddress, type Mailbox } from './continuum'
import type { Admin } from './server'
import { asksForInfo } from './speed'
import { flagEnquiry } from './inbound'
import { draftReply } from './agent'
import { companyDomain, isAutoReply, ownWords } from './reply-text'

export interface PlayState extends Play { mode: Mode; sequences: Record<string, string> }
interface Row { key: string; mode: Mode; steps: Step[] | null; whatsapp: string | null; sequences: Record<string, string> | null }

/** The built-in plays with the team lead's changes on top. */
export async function loadPlays(admin: Admin): Promise<PlayState[]> {
  const { data, error } = await admin.from('desk_plays').select('*')
  if (error) throw new Error(error.message)
  const saved = new Map(((data ?? []) as Row[]).map(r => [r.key, r]))
  return PLAYS.map(p => {
    const r = saved.get(p.key)
    return { ...p, steps: readSteps(r?.steps) ?? p.steps, whatsapp: r?.whatsapp ?? p.whatsapp, mode: r?.mode ?? p.mode ?? 'ask', sequences: r?.sequences ?? {} }
  })
}

export interface Readiness { switchedOn: boolean; key: boolean; mailbox: Mailbox | null; problem: string | null }

/** Why nothing can be sent yet, in words for the screen. */
export async function readiness(): Promise<Readiness> {
  const switchedOn = process.env.DESK_OUTBOUND_ENABLED === 'true'
  const key = continuumReady()
  const no = (problem: string) => ({ switchedOn, key, mailbox: null, problem })
  if (!key) return no('Add DESK_CONTINUUM_API_KEY (a Continuum key just for sales) in Vercel.')
  let box: Mailbox | null = null
  try { box = (await mailboxes()).find(m => m.status === 'active') ?? null } catch (e) { return no(e instanceof Error ? e.message : 'Continuum did not answer') }
  // Without a mailbox Continuum would send through its shared transactional route, which cold email must never use.
  if (!box) return no('Connect a sending mailbox in Continuum, on a domain that is not wyberai.com.')
  if (!switchedOn) return { switchedOn, key, mailbox: box, problem: 'Sending is switched off. Set DESK_OUTBOUND_ENABLED=true in Vercel when you are ready.' }
  return { switchedOn, key, mailbox: box, problem: null }
}

const hashOf = (p: PlayState, mailbox: string) => createHash('sha256').update(JSON.stringify([p.steps, mailbox])).digest('hex').slice(0, 16)

/**
 * The Continuum sequence for a play, remade when the words or the mailbox change. Continuum enrols a person in a
 * sequence only once, even after we stop it, so their second time through a play ("round") uses another copy.
 */
async function sequenceFor(admin: Admin, play: PlayState, box: Mailbox, round: number): Promise<string> {
  const slot = `${hashOf(play, box.id)}:${round}`
  if (play.sequences[slot]) return play.sequences[slot]
  // Someone who asked must not wait for office hours. 23 is the latest end hour Continuum accepts.
  const asked = play.key === 'info_request'
  const seq = await continuum<{ id: string }>('POST', '/sequences', {
    name: `Sales desk: ${play.label} (${slot})`, mailbox_id: box.id, from_name: process.env.DESK_FROM_NAME || 'WyberAi', from_email: box.username,
    // Tracking pixels and rewritten links hurt delivery of cold email, and replies are what count.
    track_opens: false, track_clicks: false, stop_on_reply: true,
    send_start_hour: asked ? 0 : 6, send_end_hour: asked ? 23 : 16, timezone: process.env.DESK_TIMEZONE || 'Asia/Dubai',
    send_days: ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', ...(asked ? ['saturday', 'sunday'] : [])],
  })
  for (const s of play.steps) await continuum('POST', `/sequences/${seq.id}/steps`, { type: 'email', delay_days: s.delay_days, ...stepContent(s) })
  const { error } = await admin.from('desk_plays').upsert({ key: play.key, mode: play.mode, steps: play.steps, whatsapp: play.whatsapp, sequences: { ...play.sequences, [slot]: seq.id }, updated_at: new Date().toISOString() }, { onConflict: 'key' })
  if (error) throw new Error(error.message)
  return seq.id
}

/** Stop every running email to this address. Returns how many could not be stopped. */
export async function stopEmails(admin: Admin, contactId: string, keep?: string): Promise<number> {
  const { data } = await admin.from('desk_sends').select('id, email, sequence_id').eq('contact_id', contactId).eq('status', 'started')
  let failed = 0
  for (const s of (data ?? []) as { id: number; email: string; sequence_id: string }[]) {
    if (s.sequence_id === keep) continue
    try {
      await continuum('DELETE', `/sequences/${s.sequence_id}/contacts/${encodeURIComponent(s.email)}`)
      await admin.from('desk_sends').update({ status: 'stopped' }).eq('id', s.id)
    } catch { failed++ }
  }
  return failed
}

/** Tell Continuum never to write to this address again, whoever asks. */
export async function suppress(admin: Admin, lead: DeskLead): Promise<void> {
  await stopEmails(admin, lead.id)
  const email = normalizeEmail(lead.email)
  if (email && continuumReady()) await continuum('POST', '/suppressions', { email })
}

export type SendResult = { ok: true; message: string } | { ok: false; error: string }

export async function startPlay(admin: Admin, lead: DeskLead & { email_status?: string | null; research?: { icebreaker?: string } | null }, key: string, user: DeskUser, custom?: PlayState): Promise<SendResult> {
  const no = (error: string) => ({ ok: false as const, error })
  if (!custom && !PLAY.has(key)) return no('Unknown email')
  if (doNotCall(lead)) return no('This person asked not to be contacted')
  const email = normalizeEmail(lead.email)
  if (!email) return no('There is no email address on this lead')
  const blocked = mayNotEmail(email)
  if (blocked) return no(blocked)

  const ready = await readiness()
  if (ready.problem || !ready.mailbox) return no(ready.problem ?? 'No mailbox')
  const play = custom ?? (await loadPlays(admin)).find(p => p.key === key)!
  if (play.mode === 'off') return no(`"${play.label}" is switched off`)

  let status = lead.email_status ?? null
  if (!status) {
    status = await verifyAddress(email)
    await admin.from('crm_contacts').update({ email_status: status }).eq('id', lead.id)
  }
  if (status === 'invalid') return no('Continuum says this address does not exist. Nothing was sent.')
  if (status === 'unsubscribed') return no('They unsubscribed. Nothing was sent.')

  const { data: earlier } = await admin.from('desk_sends').select('created_at').eq('contact_id', lead.id).eq('play', key)
  const times = ((earlier ?? []) as { created_at?: string }[]).map(s => new Date(s.created_at ?? Date.now()).getTime())
  // A double press must not send twice. A meeting can be moved the same day, so its note has a short wait.
  const wait = key === 'stage_meeting_booked' ? 10 * 60_000 : 3 * 86_400_000
  if (times.some(t => Date.now() - t < wait)) return no('They have already had this email recently. Nothing was sent.')

  const sequence = await sequenceFor(admin, play, ready.mailbox, times.length)
  // Two follow-ups running at once would look like spam, so the newest thing that happened wins.
  await stopEmails(admin, lead.id, sequence)
  const all = varsFor(lead, user.name)
  const r = await continuum<{ enrolled: number; skipped?: { reason: string }[] }>('POST', `/sequences/${sequence}/contacts`, { emails: [email], variables: all, force_move: true })
  if (!r.enrolled) return no('Continuum did not accept this address for the sequence. Nothing was sent.')

  await admin.from('desk_sends').insert({ contact_id: lead.id, play: key, email, status: 'started', sequence_id: sequence, by: user.email })
  const subject = fill(play.steps[0].subject, all)
  await admin.from('crm_activities').insert({ contact_id: lead.id, kind: 'email', summary: `Email queued: ${play.label} · "${subject}"`, by: user.email })
  return { ok: true, message: `Queued in Continuum: "${subject}"` }
}

/** After a call or a stage move: send it, offer it, or neither, as the play is set. */
export async function followUp(admin: Admin, lead: DeskLead, key: string | null, user: DeskUser): Promise<{ play: string; label: string; sent: boolean; note: string } | null> {
  if (!key) return null
  try {
    const play = (await loadPlays(admin)).find(p => p.key === key)
    if (!play || play.mode === 'off' || !lead.email) return null
    if (play.mode === 'ask') return { play: key, label: play.label, sent: false, note: 'Ready to send' }
    const r = await startPlay(admin, lead, key, user)
    return { play: key, label: play.label, sent: r.ok, note: r.ok ? r.message : r.error }
  } catch (e) {
    // The call or move is already saved; a mail problem must not make it look lost.
    return { play: key, label: PLAY.get(key)?.label ?? key, sent: false, note: e instanceof Error ? e.message : 'Email could not be started' }
  }
}

/** Unsubscribes and bounces recorded by Continuum: never email those leads again. Calls stay allowed. */
export async function syncOptOuts(admin: Admin): Promise<number> {
  let marked = 0
  for (const [reason, status] of [['unsubscribed', 'unsubscribed'], ['hard_bounce', 'invalid'], ['complaint', 'unsubscribed']]) {
    const { data } = await continuum<{ data?: { email: string }[] }>('GET', `/suppressions?reason=${reason}&limit=100`)
    for (const s of data ?? []) {
      const email = normalizeEmail(s.email)
      if (!email) continue
      const found = await admin.from('crm_contacts').select('*').eq('email', email).limit(1)
      const lead = found.data?.[0] as (DeskLead & { email_status?: string | null }) | undefined
      if (!lead || lead.email_status === status) continue
      await admin.from('crm_contacts').update({ email_status: status }).eq('id', lead.id)
      await admin.from('crm_activities').insert({ contact_id: lead.id, kind: 'email', summary: status === 'invalid' ? 'Email bounced: the address does not work' : 'Unsubscribed from our emails', by: email })
      await stopEmails(admin, lead.id)
      marked++
    }
  }
  return marked
}

/** Someone at the same company wrote from another address: put it on the lead we emailed and tell their SDR. */
async function fromColleague(admin: Admin, replyId: string, email: string, words: string): Promise<boolean> {
  const domain = companyDomain(email)
  if (!domain) return false
  const { data } = await admin.from('crm_contacts').select('*').ilike('email', `%@${domain.replace(/[%_\\]/g, '')}`).limit(5)
  const leads = (data ?? []) as DeskLead[]
  if (!leads.length) return false
  const sent = await admin.from('desk_sends').select('contact_id').in('contact_id', leads.map(l => l.id))
  const ids = new Set(((sent.data ?? []) as { contact_id: string }[]).map(x => x.contact_id))
  const lead = leads.find(l => ids.has(l.id))
  if (!lead) return false
  const { error } = await admin.from('desk_replies').insert({ reply_id: replyId, contact_id: lead.id })
  if (error) return false
  await admin.from('crm_activities').insert({ contact_id: lead.id, kind: 'email', summary: `Reply from ${email}, same company: ${words}`.slice(0, 900), by: email })
  await stopEmails(admin, lead.id)
  await flagEnquiry(admin, lead, `${email} at the same company replied: ${words}`.slice(0, 300))
    .catch(e => console.error('[desk/replies] enquiry not flagged:', e instanceof Error ? e.message : e))
  return true
}

/** Copy new replies from Continuum onto their leads and stop chasing them. */
export async function syncReplies(admin: Admin): Promise<{ read: number; matched: number }> {
  const all = await replies()
  let matched = 0
  for (const r of all) {
    const email = normalizeEmail(r.fromEmail)
    if (!email) continue
    const seen = await admin.from('desk_replies').select('reply_id').eq('reply_id', r.id).maybeSingle()
    if (seen.data) continue
    const own = ownWords(r.bodySnippet ?? '')
    const subject = r.subject ?? ''
    const words = `${subject} ${own}`.replace(/\s+/g, ' ').trim().slice(0, 700)
    const auto = isAutoReply(subject, own)
    const found = await admin.from('crm_contacts').select('*').eq('email', email).limit(1)
    const lead = (found.data?.[0] ?? null) as DeskLead | null
    if (!lead) {
      if (!auto && await fromColleague(admin, r.id, email, words)) matched++
      continue
    }
    const summary = `${auto ? 'Automatic reply' : 'Reply received'}: ${words}`
    // The same message handed to us twice under a new id must not alert anyone again.
    const again = await admin.from('crm_activities').select('id').eq('contact_id', lead.id).eq('summary', summary).gte('created_at', new Date(Date.now() - 2 * 86_400_000).toISOString()).limit(1)
    const { error } = await admin.from('desk_replies').insert({ reply_id: r.id, contact_id: lead.id })
    if (error || again.data?.length) continue
    matched++
    await admin.from('crm_activities').insert({ contact_id: lead.id, kind: auto ? 'system' : 'email', summary, by: email })
    // A machine answered: their emails carry on and nobody is waiting.
    if (auto) continue
    await admin.from('desk_enrollments').update({ status: 'stopped', note: 'They replied' }).eq('contact_id', lead.id).eq('status', 'active')
    // Asking to stop, or plain anger: either way they are never contacted again.
    const stop = /\b(unsubscribe|remove me|not interested|leave me alone|stop (emailing|calling|contacting|messaging|texting|spamming)|(do not|don'?t) (contact|email|call|message|text)|(this is|you are) spam(ming)?|report(ing)? you|f+u+c+k)/i.test(words)
    const patch: Record<string, unknown> = { last_touch_at: r.receivedAt, updated_at: new Date().toISOString() }
    if (stop) {
      patch.tags = [...new Set([...(lead.tags ?? []), 'do-not-contact'])]
      patch.next_action = 'They asked us to stop. Do not contact.'
      patch.next_action_at = null
    } else {
      if (lead.stage === 'new' || lead.stage === 'contacted' || lead.stage === 'nurture') patch.stage = 'replied'
      patch.next_action = 'Answer their reply'
      patch.next_action_at = new Date().toISOString()
    }
    await admin.from('crm_contacts').update(patch).eq('id', lead.id)
    if (stop) await suppress(admin, { ...lead, email }).catch(() => {})
    else {
      await stopEmails(admin, lead.id)
      // They are waiting on us now: alert their SDR, and send the information if that is what they asked for.
      const flagged = await flagEnquiry(admin, { ...lead, ...patch, email } as DeskLead, `Replied by email: ${words}`.slice(0, 300), { sendInfo: asksForInfo(words) })
        .catch(e => { console.error('[desk/replies] enquiry not flagged:', e instanceof Error ? e.message : e); return null })
      await draftReply(admin, { ...lead, ...patch, email } as DeskLead, r.id, words, flagged?.infoSent ?? false)
        .catch(e => console.error('[desk/replies] no draft:', e instanceof Error ? e.message : e))
    }
  }
  return { read: all.length, matched }
}
