import { createClient } from '@/lib/supabase/server'
import Link from 'next/link'
import { WyberLogo } from '@/components/shared/WyberLogo'
import GTMInboxClient from './GTMInboxClient'
import { AppTopBar } from '@/components/shared/AppTopBar';

export default async function GTMInboxPage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()

  const { data: events } = user ? await supabase
    .from('gtm_analytics_events')
    .select(`
      id, event_type, created_at, metadata, lead_id,
      gtm_leads(first_name, last_name, email, company_name, title)
    `)
    .eq('user_id', user.id)
    .in('event_type', ['email_replied', 'reply', 'REPLIED', 'call_completed', 'meeting_booked'])
    .order('created_at', { ascending: false })
    .limit(100) : { data: [] }

  return (
    <div style={{ minHeight: '100vh', background: 'var(--app-bg)', color: 'var(--app-text)', fontFamily: 'var(--font-sans)' }}>
      <AppTopBar>
        <Link href="/gtm" style={{ fontSize: 13, color: 'var(--app-text-3)', textDecoration: 'none' }}>← GTM</Link>
      </AppTopBar>
      <GTMInboxClient initialEvents={events || []} />

    </div>
  )
}
