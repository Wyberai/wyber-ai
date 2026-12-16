'use client'
export const dynamic = 'force-dynamic'
import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { WORKFLOW_GALLERY, WORKFLOW_CATEGORIES } from '@/lib/templates/workflow-gallery'
import { WyberLogo } from '@/components/shared/WyberLogo'
import { BrandLogo, getBrandDomain } from '@/components/shared/BrandLogo'
import { Navbar } from '@/components/shared/Navbar';
import { Footer } from '@/components/shared/Footer';

export default function WorkflowsPage() {
  const router = useRouter()
  const [category, setCategory] = useState('All')
  const [search, setSearch] = useState('')
  const [launching, setLaunching] = useState<string | null>(null)
  const [useError, setUseError] = useState<string | null>(null)

  const filtered = WORKFLOW_GALLERY.filter(t => {
    const matchCat = category === 'All' || t.category === category
    const matchSearch = !search || t.name.toLowerCase().includes(search.toLowerCase()) || t.description.toLowerCase().includes(search.toLowerCase())
    return matchCat && matchSearch
  })

  const handleUse = async (template: typeof WORKFLOW_GALLERY[0]) => {
    if (launching) return
    setUseError(null)
    setLaunching(template.id)

    // Client-side auth check first — avoids the redirect loop where unauthenticated
    // users get sent to /signup and end up back at dashboard → workflows → repeat.
    const supabase = createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) {
      router.push('/login?next=/workflows')
      return
    }

    try {
      const res = await fetch('/api/flows', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: template.name,
          description: template.description,
          nodes: template.nodes,
          edges: template.edges,
        }),
      })
      if (res.status === 401) {
        router.push('/login?next=/workflows')
        return
      }
      const data = await res.json()
      if (data.flow?.id) {
        router.push('/flows/' + data.flow.id)
      } else {
        setUseError(typeof data.error === 'string' ? data.error : data.error?.message || 'Failed to create workflow. Please try again.')
        setLaunching(null)
      }
    } catch {
      setUseError('Network error. Please check your connection and try again.')
      setLaunching(null)
    }
  }

  const NODE_TYPE_COLOR: Record<string, string> = {
    trigger: 'var(--app-warn)',
    ai: 'var(--app-violet)',
    action: 'var(--app-accent)',
    condition: 'var(--app-ok)',
    end: 'var(--app-text-3)',
  }

  return (
    <div style={{ minHeight: '100vh', background: 'var(--app-bg)', color: 'var(--app-text)', fontFamily: 'var(--font-sans)' }}>

      {/* Header */}
      <Navbar />

      <div style={{ maxWidth: 1200, margin: '0 auto', padding: '32px 32px' }}>

        {/* Hero */}
        <div style={{ textAlign: 'center', marginBottom: 40 }}>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 7, background: 'rgba(245,158,11,0.1)', border: '1px solid rgba(245,158,11,0.25)', borderRadius: 20, padding: '4px 14px', fontSize: 12, color: 'var(--app-warn)', marginBottom: 10, fontWeight: 700 }}>
            Coming soon
          </div>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8, background: 'rgba(34,197,94,0.08)', border: '1px solid rgba(34,197,94,0.2)', borderRadius: 20, padding: '4px 14px', fontSize: 12, color: 'var(--app-ok)', marginBottom: 16, fontWeight: 700 }}>
            ⚡ {WORKFLOW_GALLERY.length} Automation Templates
          </div>
          <h1 style={{ fontSize: 'clamp(28px,4vw,42px)', fontWeight: 800, margin: '0 0 12px', letterSpacing: '-0.03em', fontFamily: 'var(--font-display)' }}>
            Automate any business process<br />
            <span style={{ color: 'var(--app-accent)' }}>with one click</span>
          </h1>
          <p style={{ fontSize: 15, color: 'var(--app-text-3)', maxWidth: 520, margin: '0 auto 28px', lineHeight: 1.65 }}>
            {WORKFLOW_GALLERY.length} pre-built automation workflows across 7 business categories. Click any template to open it in the canvas builder with nodes pre-wired.
          </p>
          <div style={{ display: 'flex', gap: 8, maxWidth: 520, margin: '0 auto' }}>
            <input
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="Search workflows..."
              style={{ flex: 1, padding: '10px 16px', background: 'var(--app-surface)', border: '1px solid color-mix(in srgb, var(--app-text) 10%, transparent)', borderRadius: 10, color: 'var(--app-text)', fontSize: 14, outline: 'none', fontFamily: 'inherit' }}
            />
            <Link href="/flows" style={{ padding: '10px 20px', borderRadius: 10, background: 'var(--app-accent)', color: 'var(--app-on-solid)', fontSize: 14, fontWeight: 700, textDecoration: 'none', whiteSpace: 'nowrap', display: 'flex', alignItems: 'center' }}>
              + New Workflow
            </Link>
          </div>
        </div>

        {/* Inline error banner */}
        {useError && (
          <div style={{ marginBottom: 16, padding: '12px 16px', borderRadius: 10, background: 'rgba(239,68,68,0.08)', border: '1px solid rgba(239,68,68,0.2)', color: 'var(--app-bad)', fontSize: 13 }}>
            {useError}
          </div>
        )}

        {/* Category filters */}
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 28 }}>
          {WORKFLOW_CATEGORIES.map(cat => (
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
          {filtered.length} workflow{filtered.length !== 1 ? 's' : ''}{category !== 'All' ? ` in ${category}` : ''}
          {search ? ` matching "${search}"` : ''}
        </div>

        {/* Grid */}
        {filtered.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '80px 0', color: 'var(--app-text-3)' }}>
            <div style={{ fontSize: 40, marginBottom: 12 }}>⚡</div>
            <div style={{ fontSize: 16, fontWeight: 600, color: 'var(--app-text-2)', marginBottom: 8 }}>No workflows found</div>
            <div style={{ fontSize: 13 }}>Try a different search or category</div>
          </div>
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(320px, 1fr))', gap: 12 }}>
            {filtered.map(t => (
              <div key={t.id}
                style={{ background: 'var(--app-surface)', border: '1px solid color-mix(in srgb, var(--app-text) 7%, transparent)', borderRadius: 14, padding: 20, display: 'flex', flexDirection: 'column', transition: 'all 0.15s' }}
                onMouseEnter={e => { (e.currentTarget as HTMLDivElement).style.borderColor = 'rgba(14,165,233,0.25)'; (e.currentTarget as HTMLDivElement).style.transform = 'translateY(-2px)'; (e.currentTarget as HTMLDivElement).style.boxShadow = '0 8px 32px color-mix(in srgb, var(--app-bg) 30%, transparent)' }}
                onMouseLeave={e => { (e.currentTarget as HTMLDivElement).style.borderColor = 'color-mix(in srgb, var(--app-text) 7%, transparent)'; (e.currentTarget as HTMLDivElement).style.transform = 'none'; (e.currentTarget as HTMLDivElement).style.boxShadow = 'none' }}
              >
                {/* Icon + title */}
                <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12, marginBottom: 12 }}>
                  <div style={{ width: 44, height: 44, borderRadius: 12, background: 'rgba(34,197,94,0.08)', border: '1px solid rgba(34,197,94,0.15)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 22, flexShrink: 0 }}>
                    {t.icon}
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--app-text)', marginBottom: 3 }}>{t.name}</div>
                    <div style={{ fontSize: 11, color: 'var(--app-text-3)' }}>{t.category} · {t.nodes.length} steps</div>
                  </div>
                </div>

                {/* Description */}
                <p style={{ fontSize: 12, color: 'var(--app-text-2)', lineHeight: 1.55, margin: '0 0 14px', flex: 1 }}>
                  {t.description}
                </p>

                {/* Node flow preview */}
                <div style={{ display: 'flex', alignItems: 'center', gap: 4, marginBottom: 16, flexWrap: 'wrap' }}>
                  {t.nodes.map((node, i) => {
                    const toolDomain = getBrandDomain(node.tool.toLowerCase())
                    return (
                    <div key={node.id} style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                      <span style={{
                        fontSize: 11, fontWeight: 700, padding: '2px 7px', borderRadius: 8,
                        background: `${NODE_TYPE_COLOR[node.type]}12`,
                        color: NODE_TYPE_COLOR[node.type],
                        border: `1px solid ${NODE_TYPE_COLOR[node.type]}25`,
                        whiteSpace: 'nowrap',
                        display: 'flex', alignItems: 'center', gap: 4,
                      }}>
                        {toolDomain && <BrandLogo domain={toolDomain} name={node.tool} size={14} />}
                        {node.tool}
                      </span>
                      {i < t.nodes.length - 1 && (
                        <svg width="10" height="10" viewBox="0 0 10 10" fill="none">
                          <path d="M2 5h6M6 3l2 2-2 2" stroke="var(--app-text-3)" strokeWidth="1.2" strokeLinecap="round"/>
                        </svg>
                      )}
                    </div>
                    )
                  })}
                </div>

                {/* Footer */}
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <span style={{ fontSize: 11, fontWeight: 700, padding: '2px 8px', borderRadius: 10, background: 'rgba(34,197,94,0.1)', color: 'var(--app-ok)', border: '1px solid rgba(34,197,94,0.2)' }}>
                    ⚡ {t.nodes.length} steps
                  </span>
                  <button
                    onClick={() => handleUse(t)}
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
                      : 'Open in Canvas →'
                    }
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* CTA */}
        <div style={{ marginTop: 56, padding: '36px', background: 'rgba(14,165,233,0.04)', border: '1px solid rgba(14,165,233,0.12)', borderRadius: 16, textAlign: 'center' }}>
          <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--app-accent)', textTransform: 'uppercase', letterSpacing: '0.1em', marginBottom: 10 }}>Build from scratch</div>
          <div style={{ fontSize: 20, fontWeight: 800, letterSpacing: '-0.03em', marginBottom: 8, fontFamily: 'var(--font-display)' }}>Need a custom automation?</div>
          <div style={{ fontSize: 14, color: 'var(--app-text-3)', marginBottom: 20 }}>Start with a blank canvas and drag in triggers, AI steps, and actions.</div>
          <Link href="/flows" style={{ display: 'inline-block', padding: '11px 24px', borderRadius: 10, background: 'var(--app-accent)', color: 'var(--app-on-solid)', fontSize: 14, fontWeight: 700, textDecoration: 'none' }}>
            Create blank flow →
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
