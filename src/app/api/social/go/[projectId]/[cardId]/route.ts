import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/server'
import { parseAgent } from '@/lib/insights/ua'
import { rateLimit } from '@/lib/rate-limit'
import { addressesFor } from '@/lib/ops/app-uptime'
import { socialStudioOffered } from '@/lib/social/studio'

// The link inside a post: counts the visit, then sends the person on to the business's own published site. The address
// comes from our records and never from the link, so it cannot be used to send anyone elsewhere.

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export async function GET(req: NextRequest, { params }: { params: Promise<{ projectId: string; cardId: string }> }) {
  const { projectId, cardId } = await params
  const home = new URL('/', req.url)
  if (!socialStudioOffered() || !UUID.test(projectId) || !/^[a-z0-9-]{1,60}$/i.test(cardId)) return NextResponse.redirect(home)
  const admin = await createAdminClient()
  const { data: p } = await admin.from('projects').select('subdomain, custom_domain, custom_domain_verified, is_public').eq('id', projectId).maybeSingle()
  if (!p?.is_public || !p.subdomain) return NextResponse.redirect(home)
  const addresses = addressesFor(p as { subdomain: string; custom_domain: string | null; custom_domain_verified: boolean | null })
  const ip = req.headers.get('x-real-ip') ?? 'unknown'
  // Link previews and crawlers are not visitors, and one person refreshing is not many.
  if (!parseAgent(req.headers.get('user-agent')).bot && rateLimit(`social-go:${ip}:${cardId}`, 1, 600_000).allowed) {
    await admin.from('social_clicks').insert({ project_id: projectId, card_id: cardId })
  }
  return NextResponse.redirect(addresses[addresses.length - 1])
}
