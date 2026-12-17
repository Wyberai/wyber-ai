'use client'
import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { MOBILE_GALLERY, MOBILE_CATEGORIES } from '@/lib/templates/mobile-gallery'
import { WyberLogo } from '@/components/shared/WyberLogo'
import { Navbar } from '@/components/shared/Navbar';
import { Footer } from '@/components/shared/Footer';

export default function MobileTemplatesPage() {
  const router = useRouter()
  const [category, setCategory] = useState('All')
  const [search, setSearch] = useState('')
  const [launching, setLaunching] = useState<string | null>(null)

  const filtered = MOBILE_GALLERY.filter(t => {
    const matchCat = category === 'All' || t.category === category
    const matchSearch = !search || t.title.toLowerCase().includes(search.toLowerCase()) || t.description.toLowerCase().includes(search.toLowerCase())
    return matchCat && matchSearch
  })

  const handleUse = (templateId: string, prompt: string, title: string) => {
    if (launching) return
    setLaunching(templateId)
    sessionStorage.setItem('wyber_mobile_template_prompt', prompt)
    sessionStorage.setItem('wyber_mobile_template_title', title)
    router.push('/dashboard?new=mobile&template=' + templateId)
  }

  return (
    <div style={{ minHeight: '100vh', background: 'var(--app-bg)', color: 'var(--app-text)', fontFamily: 'var(--font-sans)' }}>

      {/* Header */}
      <Navbar />

      <div style={{ maxWidth: 1200, margin: '0 auto', padding: '32px 32px' }}>

        {/* Hero */}
        <div style={{ textAlign: 'center', marginBottom: 40 }}>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8, background: 'rgba(139,92,246,0.08)', border: '1px solid rgba(139,92,246,0.2)', borderRadius: 20, padding: '4px 14px', fontSize: 12, color: 'var(--app-violet)', marginBottom: 16, fontWeight: 700 }}>
            📱 {MOBILE_GALLERY.length} Mobile Templates
          </div>
          <h1 style={{ fontSize: 'clamp(28px,4vw,42px)', fontWeight: 800, margin: '0 0 12px', letterSpacing: '-0.03em', fontFamily: 'var(--font-display)' }}>
            Ship mobile apps in<br />
            <span style={{ color: 'var(--app-accent)' }}>minutes, not months</span>
          </h1>
          <p style={{ fontSize: 15, color: 'var(--app-text-3)', maxWidth: 520, margin: '0 auto 28px', lineHeight: 1.65 }}>
            {MOBILE_GALLERY.length} curated Expo templates for the most-built mobile apps. Pick one and the AI mobile builder starts from a detailed blueprint.
          </p>
          <div style={{ display: 'flex', gap: 8, maxWidth: 420, margin: '0 auto' }}>
            <input
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="Search templates..."
              style={{ flex: 1, padding: '10px 16px', background: 'var(--app-surface)', border: '1px solid color-mix(in srgb, var(--app-text) 10%, transparent)', borderRadius: 10, color: 'var(--app-text)', fontSize: 14, outline: 'none', fontFamily: 'inherit' }}
            />
          </div>
        </div>

        {/* Category filters */}
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 28 }}>
          {MOBILE_CATEGORIES.map(cat => (
            <button key={cat} onClick={() => setCategory(cat)}
              style={{
                padding: '5px 13px', borderRadius: 20, fontSize: 11, fontWeight: 600, cursor: 'pointer', border: '1px solid',
                background: category === cat ? 'var(--app-accent)' : 'transparent',
                borderColor: category === cat ? 'var(--app-accent)' : 'color-mix(in srgb, var(--app-text) 8%, transparent)',
                color: category === cat ? 'var(--app-on-solid)' : 'var(--app-text-3)',
                transition: 'all 0.15s',
              }}>
              {cat}
            </button>
          ))}
        </div>

        {/* Count */}
        <div style={{ marginBottom: 20, fontSize: 12, color: 'var(--app-text-3)' }}>
          {filtered.length} template{filtered.length !== 1 ? 's' : ''}{category !== 'All' ? ` in ${category}` : ''}
          {search ? ` matching "${search}"` : ''}
        </div>

        {/* Grid */}
        {filtered.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '80px 0', color: 'var(--app-text-3)' }}>
            <div style={{ fontSize: 40, marginBottom: 12 }}>📱</div>
            <div style={{ fontSize: 16, fontWeight: 600, color: 'var(--app-text-2)', marginBottom: 8 }}>No templates found</div>
            <div style={{ fontSize: 13 }}>Try a different search or category</div>
          </div>
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))', gap: 12 }}>
            {filtered.map(t => (
              <div key={t.id}
                style={{ background: 'var(--app-surface)', border: '1px solid color-mix(in srgb, var(--app-text) 7%, transparent)', borderRadius: 14, padding: 20, display: 'flex', flexDirection: 'column', transition: 'all 0.15s' }}
                onMouseEnter={e => { (e.currentTarget as HTMLDivElement).style.borderColor = 'rgba(14,165,233,0.25)'; (e.currentTarget as HTMLDivElement).style.transform = 'translateY(-2px)'; (e.currentTarget as HTMLDivElement).style.boxShadow = '0 8px 32px color-mix(in srgb, var(--app-bg) 30%, transparent)' }}
                onMouseLeave={e => { (e.currentTarget as HTMLDivElement).style.borderColor = 'color-mix(in srgb, var(--app-text) 7%, transparent)'; (e.currentTarget as HTMLDivElement).style.transform = 'none'; (e.currentTarget as HTMLDivElement).style.boxShadow = 'none' }}
              >
                {/* Icon + title */}
                <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12, marginBottom: 12 }}>
                  <div style={{ width: 44, height: 44, borderRadius: 12, background: 'rgba(139,92,246,0.08)', border: '1px solid rgba(139,92,246,0.15)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 22, flexShrink: 0 }}>
                    {t.icon}
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--app-text)', marginBottom: 3 }}>{t.title}</div>
                    <div style={{ fontSize: 11, color: 'var(--app-text-3)' }}>{t.category} · Expo</div>
                  </div>
                </div>

                {/* Description */}
                <p style={{ fontSize: 12, color: 'var(--app-text-2)', lineHeight: 1.55, margin: '0 0 16px', flex: 1 }}>
                  {t.description}
                </p>

                {/* Footer */}
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <span style={{ fontSize: 11, fontWeight: 700, padding: '2px 8px', borderRadius: 10, background: 'rgba(139,92,246,0.1)', color: 'var(--app-violet)', border: '1px solid rgba(139,92,246,0.2)' }}>
                    📱 Mobile
                  </span>
                  <button
                    onClick={() => handleUse(t.id, t.prompt, t.title)}
                    disabled={launching === t.id}
                    style={{
                      fontSize: 12, fontWeight: 700,
                      color: launching === t.id ? 'var(--app-text-3)' : 'var(--app-accent)',
                      border: `1px solid ${launching === t.id ? 'color-mix(in srgb, var(--app-text) 8%, transparent)' : 'rgba(14,165,233,0.3)'}`,
                      borderRadius: 8,
                      background: launching === t.id ? 'transparent' : 'rgba(14,165,233,0.08)',
                      padding: '6px 14px',
                      cursor: launching === t.id ? 'wait' : 'pointer',
                      transition: 'all 0.15s',
                      display: 'flex', alignItems: 'center', gap: 5,
                    }}>
                    {launching === t.id
                      ? <><div style={{ width: 10, height: 10, border: '1.5px solid rgba(14,165,233,0.3)', borderTopColor: 'var(--app-accent)', borderRadius: '50%', animation: 'spin 0.8s linear infinite' }} />Opening...</>
                      : 'Use Template →'
                    }
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* CTA */}
        <div style={{ marginTop: 56, padding: '36px', background: 'rgba(14,165,233,0.04)', border: '1px solid rgba(14,165,233,0.12)', borderRadius: 16, textAlign: 'center' }}>
          <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--app-accent)', textTransform: 'uppercase', letterSpacing: '0.1em', marginBottom: 10 }}>Don&apos;t see your app?</div>
          <div style={{ fontSize: 20, fontWeight: 800, letterSpacing: '-0.03em', marginBottom: 8, fontFamily: 'var(--font-display)' }}>Describe any mobile app in plain English</div>
          <div style={{ fontSize: 14, color: 'var(--app-text-3)', marginBottom: 20 }}>The AI mobile builder creates full Expo apps from your description.</div>
          <Link href="/dashboard?new=mobile" style={{ display: 'inline-block', padding: '11px 24px', borderRadius: 10, background: 'var(--app-accent)', color: 'var(--app-on-solid)', fontSize: 14, fontWeight: 700, textDecoration: 'none' }}>
            Build from scratch →
          </Link>
        </div>
      </div>

      <style>{`
        
        @keyframes spin { to { transform: rotate(360deg) } }
        input::placeholder { color: var(--app-text-3) }
      `}</style>
    <Footer />
    </div>
  )
}
