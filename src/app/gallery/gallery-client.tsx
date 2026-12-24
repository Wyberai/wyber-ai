'use client'
export const dynamic = 'force-dynamic'
import { useState, useEffect, useMemo } from 'react'
import Link from 'next/link'
import { WyberLogo } from '@/components/shared/WyberLogo'
import { Navbar } from '@/components/shared/Navbar';
import { Footer } from '@/components/shared/Footer';

const ACCENT = 'var(--app-accent)'

/** Category colours come from each template and some are too dark to read as text on the dark card (#52525b was 2.5:1). Lift only the text use, until it reaches 4.5:1 against the card. */
function readableOnDark(hex: string): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim())
  if (!m) return hex
  const n = parseInt(m[1], 16)
  let r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255
  const lin = (v: number) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4) }
  const lum = () => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b)
  // Card is about #0d1020 (luminance ~0.006); 4.5:1 needs text luminance of about 0.28 or more.
  for (let i = 0; i < 10 && lum() < 0.28; i++) { r += (255 - r) * 0.2; g += (255 - g) * 0.2; b += (255 - b) * 0.2 }
  const h = (v: number) => Math.round(v).toString(16).padStart(2, '0')
  return '#' + h(r) + h(g) + h(b)
}
const PER_PAGE = 24

// SaaS-bucket categories carry no prefix — everything else is grouped by
// its 'Mobile-' / 'Website-' / 'WebApp-' prefix.
const GROUP_ORDER = ['SaaS', 'Web Apps', 'Websites', 'Mobile Apps'] as const

function groupOf(category: string): string {
  if (category.startsWith('Mobile-')) return 'Mobile Apps'
  if (category.startsWith('Website-')) return 'Websites'
  if (category.startsWith('WebApp-')) return 'Web Apps'
  return 'SaaS'
}

const CAT_COLORS: Record<string, string> = {
  SaaS: 'var(--app-accent)', CRM: 'var(--app-violet)', Ecommerce: 'var(--app-warn)', Healthcare: '#10b981', Education: '#3b82f6',
  Finance: 'var(--app-ok)', Marketing: 'var(--app-warn)', HRPeople: '#e879f9', RealEstate: 'var(--app-warn)', Food: 'var(--app-bad)',
  Productivity: 'var(--app-accent)', Legal: '#64748b', Logistics: 'var(--app-warn)', Events: 'var(--app-violet)', Creative: '#e879f9',
  'Mobile-Social': '#3b82f6', 'Mobile-Productivity': 'var(--app-accent)', 'Mobile-Health': '#10b981',
  'Mobile-Shopping': 'var(--app-warn)', 'Mobile-Travel': '#06b6d4', 'Mobile-Finance': 'var(--app-ok)',
  'Mobile-Education': 'var(--app-violet)', 'Mobile-Food': 'var(--app-bad)', 'Mobile-Utility': '#64748b',
  'Mobile-Lifestyle': '#e879f9', 'Mobile-Business': 'var(--app-accent)', 'Mobile-Kids': 'var(--app-warn)',
}

export default function GalleryPage() {
  const [apps, setApps] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [activeCategory, setActiveCategory] = useState('All')
  const [activeGroup, setActiveGroup] = useState('SaaS')
  const [search, setSearch] = useState('')
  const [sort, setSort] = useState<'popular' | 'name' | 'newest'>('popular')
  const [page, setPage] = useState(1)

  useEffect(() => {
    import('@/lib/supabase/client').then(({ createClient }) => {
      createClient()
        .from('prebuilt_apps')
        .select('id, name, category, description, keywords, preview_color, use_count')
        .eq('valid', true)
        .order('use_count', { ascending: false })
        .then(({ data }) => {
          setApps(data || [])
          setLoading(false)
        })
    }).catch(() => setLoading(false))
  }, [])

  const visibleCategories = useMemo(() => {
    if (activeGroup === 'All') return [...new Set(apps.map(a => a.category))]
    return [...new Set(apps.filter(a => groupOf(a.category) === activeGroup).map(a => a.category))]
  }, [apps, activeGroup])

  const filtered = useMemo(() => {
    let result = apps.filter(a => {
      const matchGroup = activeGroup === 'All' || groupOf(a.category) === activeGroup
      const matchCat = activeCategory === 'All' || a.category === activeCategory
      const matchSearch = !search || a.name.toLowerCase().includes(search.toLowerCase()) || a.description?.toLowerCase().includes(search.toLowerCase())
      return matchGroup && matchCat && matchSearch
    })
    if (sort === 'name') result.sort((a, b) => a.name.localeCompare(b.name))
    if (sort === 'newest') result.sort((a, b) => (b.id > a.id ? 1 : -1))
    return result
  }, [apps, activeGroup, activeCategory, search, sort])

  const totalPages = Math.ceil(filtered.length / PER_PAGE)
  const paginated = filtered.slice((page - 1) * PER_PAGE, page * PER_PAGE)

  useEffect(() => { setPage(1) }, [activeCategory, activeGroup, search, sort])

  return (
    <div style={{ minHeight: '100vh', background: 'var(--app-bg)', color: 'var(--app-text)', fontFamily: 'var(--font-sans)' }}>
      <Navbar />

      <div style={{ maxWidth: 1200, margin: '0 auto', padding: 'clamp(32px,4vw,56px) clamp(16px,4vw,48px)' }}>
        {/* Header */}
        <div style={{ marginBottom: 32 }}>
          <div style={{ fontSize: 11, fontWeight: 700, color: ACCENT, letterSpacing: '0.1em', textTransform: 'uppercase', marginBottom: 10 }}>Free templates</div>
          <h1 style={{ fontFamily: 'var(--font-display)', fontSize: 'clamp(26px,3.5vw,40px)', fontWeight: 800, letterSpacing: '-0.04em', marginBottom: 8 }}>
            {apps.length > 0 ? `${apps.length}` : ''} free, ready-to-use apps
          </h1>
          <p style={{ fontSize: 15, color: 'var(--app-text-3)', maxWidth: 500 }}>Every app here is free to load — 0 credits. Click one to open it instantly, or go to the dashboard and describe something completely custom — AI builds it from scratch in minutes.</p>
          <p style={{ fontSize: 15, marginTop: 10 }}><a href="/gallery/apps" style={{ color: 'var(--app-text)', fontWeight: 700 }}>New: ready-made apps with live previews →</a></p>
        </div>

        {/* Search + Sort bar */}
        <div style={{ display: 'flex', gap: 12, marginBottom: 28, alignItems: 'center', flexWrap: 'wrap' }}>
          <div style={{ position: 'relative', flex: 1, minWidth: 240 }}>
            <svg style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', opacity: 0.35 }} width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="var(--app-text)" strokeWidth="2"><circle cx="11" cy="11" r="8"/><path d="M21 21l-4.35-4.35"/></svg>
            <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search templates..."
              style={{ width: '100%', padding: '10px 14px 10px 38px', borderRadius: 10, border: '1px solid color-mix(in srgb, var(--app-text) 10%, transparent)', background: 'var(--app-surface)', color: 'var(--app-text)', fontSize: 13, fontFamily: 'inherit', outline: 'none', boxSizing: 'border-box' }}
            />
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span style={{ fontSize: 12, color: 'var(--app-text-3)' }}>Sort by</span>
            <select value={sort} onChange={e => setSort(e.target.value as any)}
              style={{ padding: '8px 12px', borderRadius: 8, border: '1px solid color-mix(in srgb, var(--app-text) 10%, transparent)', background: 'var(--app-surface)', color: 'var(--app-text)', fontSize: 12, fontFamily: 'inherit', outline: 'none', cursor: 'pointer' }}>
              <option value="popular">Most popular</option>
              <option value="name">A → Z</option>
              <option value="newest">Newest</option>
            </select>
          </div>
          <div style={{ fontSize: 12, color: 'var(--app-text-3)' }}>
            Showing {Math.min((page - 1) * PER_PAGE + 1, filtered.length)}–{Math.min(page * PER_PAGE, filtered.length)} of {filtered.length}
          </div>
        </div>

        <div className="gal-wrap" style={{ display: 'flex', gap: 28 }}>
          {/* Sidebar */}
          <div className="gal-side" style={{ width: 200, flexShrink: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
            <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--app-text-3)', textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 8 }}>Browse by category</div>

            {/* Group toggles */}
            {GROUP_ORDER.map(g => (
              <button key={g} onClick={() => { setActiveGroup(g); setActiveCategory('All') }}
                style={{
                  padding: '8px 12px', borderRadius: 8, border: 'none', textAlign: 'left',
                  background: activeGroup === g ? 'rgba(14,165,233,0.1)' : 'transparent',
                  color: activeGroup === g ? ACCENT : 'var(--app-text-2)',
                  fontSize: 13, fontWeight: activeGroup === g ? 700 : 500,
                  cursor: 'pointer', fontFamily: 'inherit', transition: 'all 0.15s',
                }}
              >{g} ({apps.filter(a => groupOf(a.category) === g).length})</button>
            ))}

            <div style={{ height: 1, background: 'color-mix(in srgb, var(--app-text) 6%, transparent)', margin: '8px 0' }} />

            {/* Category list */}
            <button onClick={() => setActiveCategory('All')}
              style={{ padding: '6px 12px', borderRadius: 6, border: 'none', textAlign: 'left', background: activeCategory === 'All' ? 'rgba(14,165,233,0.08)' : 'transparent', color: activeCategory === 'All' ? ACCENT : 'var(--app-text-3)', fontSize: 12, fontWeight: activeCategory === 'All' ? 600 : 400, cursor: 'pointer', fontFamily: 'inherit' }}>
              All categories
            </button>
            {visibleCategories.sort().map(cat => {
              const count = apps.filter(a => a.category === cat).length
              const displayName = cat.replace(/^(Mobile|Website|WebApp)-/, '')
              return (
                <button key={cat} onClick={() => setActiveCategory(cat)}
                  style={{
                    padding: '6px 12px', borderRadius: 6, border: 'none', textAlign: 'left',
                    background: activeCategory === cat ? (CAT_COLORS[cat] || ACCENT) + '12' : 'transparent',
                    color: activeCategory === cat ? (CAT_COLORS[cat] || ACCENT) : 'var(--app-text-3)',
                    fontSize: 12, fontWeight: activeCategory === cat ? 600 : 400,
                    cursor: 'pointer', fontFamily: 'inherit', transition: 'all 0.1s',
                    display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                  }}>
                  <span>{displayName}</span>
                  <span style={{ fontSize: 11, color: 'var(--app-text-3)' }}>{count}</span>
                </button>
              )
            })}
          </div>

          {/* Cards grid */}
          <div style={{ flex: 1, minWidth: 0 }}>
            {loading ? (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: 14 }}>
                {Array(12).fill(0).map((_, i) => (
                  <div key={i} style={{ height: 160, borderRadius: 14, background: 'var(--app-surface)', border: '1px solid color-mix(in srgb, var(--app-text) 6%, transparent)', animation: 'pulse 1.5s ease infinite' }} />
                ))}
              </div>
            ) : filtered.length === 0 ? (
              <div style={{ textAlign: 'center', padding: 80, color: 'var(--app-text-3)' }}>
                <div style={{ fontSize: 32, marginBottom: 12 }}>🔍</div>
                <div style={{ fontSize: 15, fontWeight: 600, marginBottom: 4 }}>No templates found</div>
                <div style={{ fontSize: 13 }}>Try a different search or category</div>
              </div>
            ) : (
              <>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: 14 }}>
                  {paginated.map(app => {
                    const color = app.preview_color || CAT_COLORS[app.category] || ACCENT
                    const isMobile = app.category?.startsWith('Mobile-')
                    return (
                      <Link key={app.id} href={`/templates/${app.id}`} style={{ textDecoration: 'none', color: 'inherit' }}>
                        <div style={{
                          padding: '20px 18px', borderRadius: 14, height: '100%',
                          background: `linear-gradient(135deg, color-mix(in srgb, ${color} 3%, transparent) 0%, var(--app-surface) 60%)`,
                          border: `1px solid color-mix(in srgb, ${color} 13%, transparent)`,
                          display: 'flex', flexDirection: 'column', gap: 8,
                          cursor: 'pointer', transition: 'all 0.2s', boxSizing: 'border-box',
                        }}
                          onMouseEnter={e => { (e.currentTarget as HTMLElement).style.borderColor = color + '50'; (e.currentTarget as HTMLElement).style.transform = 'translateY(-3px)'; (e.currentTarget as HTMLElement).style.boxShadow = `0 8px 24px color-mix(in srgb, ${color} 8%, transparent)` }}
                          onMouseLeave={e => { (e.currentTarget as HTMLElement).style.borderColor = color + '20'; (e.currentTarget as HTMLElement).style.transform = 'none'; (e.currentTarget as HTMLElement).style.boxShadow = 'none' }}>

                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 }}>
                            <div style={{ width: 32, height: 32, borderRadius: 8, background: color + '18', border: `1px solid color-mix(in srgb, ${color} 19%, transparent)`, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 14 }}>
                              {isMobile ? '📱' : '🌐'}
                            </div>
                            <span style={{ fontSize: 11, fontWeight: 700, padding: '2px 8px', borderRadius: 10, background: color + '15', color: readableOnDark(color), border: `1px solid color-mix(in srgb, ${color} 15%, transparent)`, textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                              {app.category?.replace(/^(Mobile|Website|WebApp)-/, '')}
                            </span>
                          </div>

                          <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--app-text)', lineHeight: 1.3 }}>{app.name}</div>
                          <div style={{ fontSize: 11, color: 'var(--app-text-3)', lineHeight: 1.5, flex: 1, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
                            {app.description || `${app.name} — ready to use.`}
                          </div>

                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 4 }}>
                            <span style={{ fontSize: 11, color: readableOnDark(color), fontWeight: 600 }}>Use template →</span>
                            <span style={{ fontSize: 11, color: 'var(--app-text-3)' }}>0 credits</span>
                          </div>
                        </div>
                      </Link>
                    )
                  })}
                </div>

                {/* Pagination */}
                {totalPages > 1 && (
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, marginTop: 32 }}>
                    <button onClick={() => setPage(p => Math.max(1, p - 1))} disabled={page === 1}
                      style={{ padding: '8px 14px', borderRadius: 8, border: '1px solid color-mix(in srgb, var(--app-text) 10%, transparent)', background: 'transparent', color: page === 1 ? 'var(--app-text-3)' : 'var(--app-text-2)', fontSize: 12, cursor: page === 1 ? 'default' : 'pointer', fontFamily: 'inherit' }}>
                      ← Prev
                    </button>
                    {Array.from({ length: Math.min(totalPages, 7) }, (_, i) => {
                      const p = totalPages <= 7 ? i + 1 : page <= 4 ? i + 1 : page >= totalPages - 3 ? totalPages - 6 + i : page - 3 + i
                      if (p < 1 || p > totalPages) return null
                      return (
                        <button key={p} onClick={() => setPage(p)}
                          style={{ width: 34, height: 34, borderRadius: 8, border: `1px solid ${page === p ? ACCENT + '40' : 'color-mix(in srgb, var(--app-text) 8%, transparent)'}`, background: page === p ? ACCENT + '15' : 'transparent', color: page === p ? ACCENT : 'var(--app-text-3)', fontSize: 12, fontWeight: page === p ? 700 : 400, cursor: 'pointer', fontFamily: 'inherit' }}>
                          {p}
                        </button>
                      )
                    })}
                    <button onClick={() => setPage(p => Math.min(totalPages, p + 1))} disabled={page === totalPages}
                      style={{ padding: '8px 14px', borderRadius: 8, border: '1px solid color-mix(in srgb, var(--app-text) 10%, transparent)', background: 'transparent', color: page === totalPages ? 'var(--app-text-3)' : 'var(--app-text-2)', fontSize: 12, cursor: page === totalPages ? 'default' : 'pointer', fontFamily: 'inherit' }}>
                      Next →
                    </button>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </div>

      <style>{`@keyframes pulse{0%,100%{opacity:1}50%{opacity:.5}}`}</style>
    <Footer />
    </div>
  )
}
