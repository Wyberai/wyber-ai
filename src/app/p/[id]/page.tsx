export const dynamic = 'force-dynamic'

import { createAdminClient } from '@/lib/supabase/server'
import { notFound } from 'next/navigation'
import type { Metadata } from 'next'
import Link from 'next/link'

type Props = { params: Promise<{ id: string }> }

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params
  const admin = await createAdminClient()
  const { data: project } = await admin
    .from('projects')
    .select('name, thumbnail_url')
    .eq('id', id)
    .eq('is_public', true)
    .single()

  if (!project) return { title: 'App not found — WyberAi' }

  return {
    title: `${project.name} — Built with WyberAi`,
    description: `Check out ${project.name}, built in minutes with WyberAi. No code required.`,
    openGraph: {
      title: `${project.name} — Built with WyberAi`,
      description: 'Built in minutes with WyberAi. No code required.',
      images: project.thumbnail_url
        ? [{ url: project.thumbnail_url, width: 1200, height: 630 }]
        : [{ url: `https://wyberai.com/api/og?title=${encodeURIComponent(project.name)}&sub=Built+with+Wyber+AI`, width: 1200, height: 630 }],
    },
    twitter: { card: 'summary_large_image' },
  }
}

export default async function PublicProjectPage({ params }: Props) {
  const { id } = await params
  const admin = await createAdminClient()

  const { data: project } = await admin
    .from('projects')
    .select('id, name, deployed_url, published_url, thumbnail_url, framework, created_at, user_id')
    .eq('id', id)
    .eq('is_public', true)
    .single()

  if (!project) notFound()

  // Only a secure web address is ever framed: these values are saved on the project.
  const previewUrl = [project.deployed_url, project.published_url].find(u => typeof u === 'string' && u.startsWith('https://')) ?? null

  return (
    <div style={{ minHeight: '100vh', background: 'var(--app-bg)', color: 'var(--app-text)', fontFamily: 'var(--font-sans)' }}>

      {/* Nav */}
      <nav style={{ padding: '0 clamp(16px,4vw,48px)', height: 56, display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderBottom: '1px solid color-mix(in srgb, var(--app-text) 6%, transparent)', background: 'color-mix(in srgb, var(--app-surface) 90%, transparent)', backdropFilter: 'blur(16px)', position: 'sticky', top: 0, zIndex: 100 }}>
        <Link href="/" style={{ display: 'flex', alignItems: 'center', gap: 8, textDecoration: 'none' }}>
          <svg width="24" height="24" viewBox="0 0 32 32" fill="none">
            <rect width="32" height="32" rx="8" fill="var(--app-accent)"/>
            <path d="M20 7L11 16L20 25" stroke="white" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round"/>
            <path d="M23 11L28 16L23 21" stroke="white" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" opacity="0.4"/>
          </svg>
          <span style={{ fontSize: 15, fontWeight: 700, color: 'var(--app-text)', letterSpacing: '-0.03em' }}>WyberAi</span>
        </Link>
        <Link href="/signup" style={{ padding: '7px 16px', borderRadius: 8, background: 'var(--app-accent)', color: 'var(--app-on-solid)', fontSize: 13, fontWeight: 700, textDecoration: 'none', boxShadow: '0 2px 12px rgba(14,165,233,0.35)' }}>
          Build your own free →
        </Link>
      </nav>

      {/* Hero */}
      <div style={{ maxWidth: 900, margin: '0 auto', padding: 'clamp(32px,5vw,64px) clamp(16px,4vw,48px) 0' }}>
        <div style={{ marginBottom: 28 }}>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '4px 12px', borderRadius: 20, background: 'rgba(14,165,233,0.08)', border: '1px solid rgba(14,165,233,0.2)', fontSize: 11, fontWeight: 700, color: 'var(--app-accent)', textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 14 }}>
            ⚡ Built with WyberAi
          </div>
          <h1 style={{ fontFamily: 'var(--font-display)', fontSize: 'clamp(24px,4vw,40px)', fontWeight: 800, letterSpacing: '-0.04em', marginBottom: 12, lineHeight: 1.1, color: 'var(--app-text)' }}>
            {project.name}
          </h1>
          <p style={{ fontSize: 15, color: 'var(--app-text-3)', lineHeight: 1.65 }}>
            This app was built in minutes using WyberAi — no coding required.
          </p>
        </div>

        {/* Preview */}
        {previewUrl ? (
          <div style={{ borderRadius: 16, overflow: 'hidden', border: '1px solid color-mix(in srgb, var(--app-text) 8%, transparent)', boxShadow: '0 24px 64px color-mix(in srgb, var(--app-bg) 50%, transparent)', marginBottom: 32, background: 'var(--app-surface)' }}>
            {/* Browser chrome */}
            <div style={{ padding: '10px 14px', background: 'var(--app-surface)', borderBottom: '1px solid color-mix(in srgb, var(--app-text) 6%, transparent)', display: 'flex', alignItems: 'center', gap: 8 }}>
              <div style={{ display: 'flex', gap: 5 }}>
                {['var(--app-bad)','var(--app-warn)','var(--app-ok)'].map(c => <div key={c} style={{ width: 10, height: 10, borderRadius: '50%', background: c, opacity: 0.7 }} />)}
              </div>
              <div style={{ flex: 1, background: 'color-mix(in srgb, var(--app-text) 5%, transparent)', borderRadius: 6, padding: '4px 12px', fontSize: 11, color: 'var(--app-text-3)', textAlign: 'center', maxWidth: 300, margin: '0 auto' }}>
                {previewUrl.replace('https://', '')}
              </div>
              <a href={previewUrl} target="_blank" rel="noopener noreferrer"
                style={{ fontSize: 11, color: 'var(--app-accent)', textDecoration: 'none', fontWeight: 600, padding: '3px 10px', borderRadius: 6, border: '1px solid rgba(14,165,233,0.3)', background: 'rgba(14,165,233,0.06)' }}>
                Open ↗
              </a>
            </div>
            <iframe
              src={previewUrl}
              style={{ width: '100%', height: 600, border: 'none', display: 'block' }}
              title={project.name}
              sandbox="allow-scripts allow-same-origin allow-forms allow-popups"
            />
          </div>
        ) : project.thumbnail_url ? (
          <div style={{ borderRadius: 16, overflow: 'hidden', border: '1px solid color-mix(in srgb, var(--app-text) 8%, transparent)', marginBottom: 32 }}>
            <img src={project.thumbnail_url} alt={project.name} style={{ width: '100%', display: 'block' }} />
          </div>
        ) : (
          <div style={{ borderRadius: 16, border: '1px solid color-mix(in srgb, var(--app-text) 8%, transparent)', background: 'var(--app-surface)', marginBottom: 32, height: 300, display: 'flex', alignItems: 'center', justifyContent: 'center', flexDirection: 'column', gap: 12 }}>
            <div style={{ fontSize: 48 }}>⚡</div>
            <div style={{ fontSize: 15, color: 'var(--app-text-3)' }}>Preview not available</div>
          </div>
        )}

        {/* CTA */}
        <div style={{ textAlign: 'center', padding: '40px 24px', borderRadius: 16, background: 'rgba(14,165,233,0.04)', border: '1px solid rgba(14,165,233,0.12)', marginBottom: 48 }}>
          <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--app-accent)', textTransform: 'uppercase', letterSpacing: '0.1em', marginBottom: 12 }}>Want to build something like this?</div>
          <div style={{ fontFamily: 'var(--font-display)', fontSize: 'clamp(20px,3vw,28px)', fontWeight: 800, letterSpacing: '-0.03em', marginBottom: 8, color: 'var(--app-text)' }}>
            Build your own app in 60 seconds
          </div>
          <div style={{ fontSize: 14, color: 'var(--app-text-3)', marginBottom: 24 }}>No code required. 30 free credits. No card needed.</div>
          <div style={{ display: 'flex', gap: 12, justifyContent: 'center', flexWrap: 'wrap' }}>
            <Link href="/signup" style={{ padding: '13px 28px', borderRadius: 10, background: 'var(--app-accent)', color: 'var(--app-on-solid)', fontSize: 14, fontWeight: 700, textDecoration: 'none', boxShadow: '0 4px 20px rgba(14,165,233,0.35)' }}>
              Start building free →
            </Link>
            <Link href="/gallery" style={{ padding: '13px 22px', borderRadius: 10, border: '1px solid color-mix(in srgb, var(--app-text) 10%, transparent)', color: 'var(--app-text-2)', fontSize: 14, textDecoration: 'none' }}>
              Browse gallery
            </Link>
          </div>
        </div>
      </div>

    </div>
  )
}
