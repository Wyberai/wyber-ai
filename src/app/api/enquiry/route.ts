// The public "tell us what you want built" form (/enquire). The enquiry goes straight to the sales desk; if it cannot
// be saved there, an email to us carries it, and only when both fail is the visitor told to try again.

import { NextResponse, type NextRequest } from 'next/server'
import { createAdminClient } from '@/lib/supabase/server'
import { rateLimitDb } from '@/lib/rate-limit-db'
import { sendDeskEnquiryAlert } from '@/lib/email'
import { readEnquiry } from '@/lib/desk/enquiry'
import { recordEnquiry } from '@/lib/desk/inbound'
import type { Admin } from '@/lib/desk/server'

export const maxDuration = 60

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null) as Record<string, unknown> | null
  if (!body) return NextResponse.json({ error: 'Bad request' }, { status: 400 })
  // Honeypot: the field is hidden, so only a bot fills it.
  if (String(body.website ?? '').trim()) return NextResponse.json({ ok: true })

  const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown'
  if (!(await rateLimitDb(`enquiry:${ip}`, 5, 10 * 60_000)).allowed) {
    return NextResponse.json({ error: 'Too many tries. Please wait a few minutes, or email hello@wyberai.com.' }, { status: 429 })
  }
  const read = readEnquiry(body)
  if (!read.ok) return NextResponse.json({ error: read.error }, { status: 400 })
  const e = read.enquiry

  // A daily ceiling on the automatic email, so the form cannot be used to mail strangers in bulk.
  const sendInfo = (await rateLimitDb('enquiry-info-mail', 40, 86_400_000)).allowed
  const details = [`Wants built: ${e.need}`, e.company && `Company: ${e.company}`, e.phone && `Phone: ${e.phone}`, e.budget && `Budget: ${e.budget}`, e.timeline && `Timeline: ${e.timeline}`].filter(Boolean).join(' · ')

  let leadId: string | null = null
  try {
    const admin = await createAdminClient() as unknown as Admin
    leadId = await recordEnquiry(admin, {
      name: e.name, email: e.email, phone: e.phone, company: e.company, country: e.country,
      source: 'enquiry_form', segment: 'business', stage: 'new', tags: ['enquiry'], notes: details,
      nextAction: 'Answer their enquiry', nextActionAt: new Date().toISOString(),
    }, `Sent the enquiry form: ${e.need}`, { sendInfo })
    if (leadId) {
      // What they just told us, in full, even when they were already in the CRM.
      await admin.from('crm_activities').insert({ contact_id: leadId, kind: 'note', summary: `Enquiry form · ${details}`.slice(0, 1000), by: null })
      const { data } = await admin.from('crm_contacts').select('need, budget_band, timeline').eq('id', leadId).maybeSingle()
      const patch = Object.fromEntries(Object.entries({ need: e.need.slice(0, 500), budget_band: e.budget, timeline: e.timeline })
        .filter(([k, v]) => v && data && !data[k]))
      if (Object.keys(patch).length) await admin.from('crm_contacts').update(patch).eq('id', leadId)
    }
  } catch (err) {
    console.error('[enquiry] desk:', err instanceof Error ? err.message : err)
  }

  if (!leadId) {
    try {
      await sendDeskEnquiryAlert(null, { id: null, name: e.name, company: e.company, phone: e.phone, email: e.email, why: `Enquiry form (not saved in the desk). ${details}`, blocked: false, whatsapp: null })
    } catch (err) {
      console.error('[enquiry] alert:', err instanceof Error ? err.message : err)
      return NextResponse.json({ error: 'Something went wrong. Please email hello@wyberai.com.' }, { status: 502 })
    }
  }
  return NextResponse.json({ ok: true })
}
