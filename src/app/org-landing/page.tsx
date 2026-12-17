import { notFound } from 'next/navigation'
import Link from 'next/link'
import { createServiceClient } from '@/lib/supabase/server'

export default async function OrgLandingPage({ searchParams }: { searchParams: Promise<{ domain?: string }> }) {
  const { domain } = await searchParams
  if (!domain) notFound()

  const db = createServiceClient()
  const { data: org } = await db
    .from('organizations')
    .select('*, ai_employees(id, name, emoji, role, slug, is_active), clients(id, name, slug, status)')
    .eq('custom_domain', domain)
    .single()

  if (!org) {
    return (
      <div style={{ minHeight: '100vh', background: 'var(--app-bg)', fontFamily: 'var(--font-sans)', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 12, color: 'var(--app-text-3)' }}>
        <div style={{ fontSize: 32 }}>🤖</div>
        <p style={{ fontSize: 16 }}>No AI employees found for {domain}</p>
        <Link href="https://wyberai.com" style={{ color: 'var(--app-accent)', fontSize: 14 }}>Powered by WyberAi</Link>
      </div>
    )
  }

  const employees = org.ai_employees?.filter((e: { is_active: boolean }) => e.is_active) ?? []
  // Tier-A white-labeling: this branded portal LINKS OUT to wyberai.com/client/[slug]
  // rather than serving it on this domain — true per-client custom domains
  // would need new domain-verification infra (see the agency-mode plan's
  // explicit Phase 4 note), not composition of what already exists.
  const clients = (org.clients ?? []).filter((c: { status: string }) => c.status === 'active')

  return (
    <div style={{ minHeight: '100vh', background: 'var(--app-bg)', fontFamily: 'var(--font-sans)', color: 'var(--app-text)' }}>
      <nav style={{ borderBottom: '1px solid var(--app-line)', background: 'var(--app-surface)', padding: '0 32px', height: 56, display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <div style={{ fontSize: 16, fontWeight: 800, color: 'var(--app-text)', letterSpacing: '-0.03em' }}>{org.name}</div>
        <a href="https://wyberai.com" style={{ fontSize: 11, color: 'var(--app-text-3)', textDecoration: 'none' }}>Powered by WyberAi</a>
      </nav>

      <div style={{ maxWidth: 900, margin: '0 auto', padding: '56px 32px 80px' }}>
        <h1 style={{ fontSize: 28, fontWeight: 800, letterSpacing: '-0.04em', color: 'var(--app-text)', margin: '0 0 8px' }}>
          {org.name}'s AI Team
        </h1>
        <p style={{ color: 'var(--app-text-3)', fontSize: 15, margin: '0 0 40px' }}>
          {employees.length} AI employee{employees.length !== 1 ? 's' : ''} working for {org.name}
        </p>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: 14 }}>
          {employees.map((emp: { id: string; slug: string; emoji: string; name: string; role: string }) => (
            <Link key={emp.id} href={`/${emp.slug ?? emp.id}`} style={{ textDecoration: 'none' }}>
              <div style={{ background: 'var(--app-surface)', border: '1px solid var(--app-line)', borderRadius: 14, padding: '18px 20px', display: 'flex', gap: 14, alignItems: 'center' }}>
                <div style={{ width: 44, height: 44, borderRadius: 11, background: 'var(--app-raised)', border: '1px solid var(--app-line-2)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 22, flexShrink: 0 }}>{emp.emoji}</div>
                <div>
                  <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--app-text)' }}>{emp.name}</div>
                  <div style={{ fontSize: 12, color: 'var(--app-text-3)', marginTop: 2 }}>{emp.role}</div>
                </div>
              </div>
            </Link>
          ))}
        </div>

        {clients.length > 0 && (
          <>
            <h2 style={{ fontSize: 20, fontWeight: 800, letterSpacing: '-0.03em', color: 'var(--app-text)', margin: '48px 0 8px' }}>Clients</h2>
            <p style={{ color: 'var(--app-text-3)', fontSize: 13, margin: '0 0 20px' }}>{clients.length} active client{clients.length !== 1 ? 's' : ''}</p>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: 12 }}>
              {clients.map((c: { id: string; name: string; slug: string }) => (
                <a key={c.id} href={`https://wyberai.com/client/${c.slug}`} target="_blank" rel="noreferrer" style={{ textDecoration: 'none' }}>
                  <div style={{ background: 'var(--app-surface)', border: '1px solid var(--app-line)', borderRadius: 12, padding: '14px 16px', fontSize: 13, fontWeight: 600, color: 'var(--app-text)' }}>{c.name} ↗</div>
                </a>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  )
}
