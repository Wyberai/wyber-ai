'use client'
export const dynamic = 'force-dynamic'
import { useEffect, useState, useCallback } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { WyberLogo } from '@/components/shared/WyberLogo'
import { Navbar } from '@/components/shared/Navbar';
import { Footer } from '@/components/shared/Footer';

const CATEGORIES = [
  'All','Sales & Revenue','Customer Support','Finance','Marketing',
  'HR & People','IT & Security','Operations','Legal & Compliance',
  'Executive','Healthcare','Real Estate','Insurance','Ecommerce',
  'Education','Nonprofit','Government','Hospitality','Professional Services'
]

const COMPLEXITY_COLOR: Record<string,string> = {
  Enterprise: 'var(--app-violet)', Growth: 'var(--app-ok)', Ready: 'var(--app-accent)'
}

const CATEGORY_ICON: Record<string, { emoji: string; color: string }> = {
  'Sales & Revenue': { emoji: '🎯', color: 'var(--app-ok)' },
  'Customer Support': { emoji: '🎧', color: 'var(--app-warn)' },
  'Finance': { emoji: '💰', color: 'var(--app-ok)' },
  'Marketing': { emoji: '📣', color: '#e879f9' },
  'HR & People': { emoji: '👥', color: 'var(--app-violet)' },
  'IT & Security': { emoji: '🔒', color: 'var(--app-bad)' },
  'Operations': { emoji: '⚙️', color: 'var(--app-accent)' },
  'Legal & Compliance': { emoji: '⚖️', color: 'var(--app-violet)' },
  'Executive': { emoji: '👔', color: 'var(--app-warn)' },
  'Healthcare': { emoji: '🏥', color: '#14b8a6' },
  'Real Estate': { emoji: '🏠', color: '#06b6d4' },
  'Insurance': { emoji: '🛡️', color: '#3b82f6' },
  'Ecommerce': { emoji: '🛒', color: '#ec4899' },
  'Education': { emoji: '📚', color: 'var(--app-violet)' },
  'Nonprofit': { emoji: '💚', color: 'var(--app-ok)' },
  'Government': { emoji: '🏛️', color: '#64748b' },
  'Hospitality': { emoji: '🏨', color: 'var(--app-warn)' },
  'Professional Services': { emoji: '💼', color: 'var(--app-accent)' },
}

interface Agent {
  id: string; agent_id: string; name: string; category: string;
  primary_buyer: string; problem: string; outcome: string;
  complexity: string; is_featured: boolean;
}

export default function AgentsPage() {
  const router = useRouter()
  const [agents, setAgents] = useState<Agent[]>([])
  const [total, setTotal] = useState<number | null>(null)
  const [page, setPage] = useState(1)
  const [category, setCategory] = useState('All')
  const [search, setSearch] = useState('')
  const [searchInput, setSearchInput] = useState('')
  const [loading, setLoading] = useState(true)
  const [featured, setFeatured] = useState(false)
  const [openingId, setOpeningId] = useState<string | null>(null)

  const fetchAgents = useCallback(async () => {
    setLoading(true)
    try {
      const params = new URLSearchParams({
        page: String(page), limit: '24',
        ...(category !== 'All' && { category }),
        ...(search && { search }),
        ...(featured && { featured: 'true' }),
      })
      const res = await fetch(`/api/agents?${params}`)
      if (res.status === 401) { router.push('/login?next=/agents'); return }
      const data = await res.json()
      setAgents(data.agents || [])
      setTotal(data.total || 0)
    } catch { /* network error — loading state clears in finally */ } finally { setLoading(false) }
  }, [page, category, search, featured])

  useEffect(() => { fetchAgents() }, [fetchAgents])

  const handleSearch = () => { setSearch(searchInput); setPage(1) }
  const handleCategory = (cat: string) => { setCategory(cat); setPage(1) }

  const handleOpenAgent = async (agentId: string) => {
    if (openingId) return
    setOpeningId(agentId)
    try {
      const res = await fetch('/api/build-from-agent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ agentId })
      })
      const data = await res.json()
      if (data.projectId) {
        // Store canvas data so AgentCanvas can hydrate from it on first load
        if (data.canvasData) sessionStorage.setItem(`wyber_canvas_${data.projectId}`, data.canvasData)
        router.push(`/project/${data.projectId}?type=agent`)
      } else if (res.status === 401) {
        router.push('/login')
      } else {
        alert('Failed to open agent: ' + (data.error || 'Unknown error'))
      }
    } catch (err) {
      alert('Failed to open agent')
    } finally {
      setOpeningId(null)
    }
  }

  return (
    <div style={{ minHeight:'100vh', background:'var(--app-bg)', color:'var(--app-text)', fontFamily: 'var(--font-sans)' }}>

      {/* Header */}
      <Navbar />

      <div style={{ maxWidth:1200, margin:'0 auto', padding:'32px 32px' }}>
        {/* Hero */}
        <div style={{ textAlign:'center', marginBottom:40 }}>
          <div style={{ display:'inline-flex', alignItems:'center', gap:7, background:'rgba(245,158,11,0.1)', border:'1px solid rgba(245,158,11,0.25)', borderRadius:20, padding:'4px 14px', fontSize:12, color:'var(--app-warn)', marginBottom:10, fontWeight:700 }}>
            Coming soon
          </div>
          <div style={{ display:'inline-flex', alignItems:'center', gap:8, background:'rgba(14,165,233,0.08)', border:'1px solid rgba(14,165,233,0.2)', borderRadius:20, padding:'4px 14px', fontSize:12, color:'var(--app-accent)', marginBottom:16, fontWeight:700 }}>
            ⚡ {total === null ? '…' : total.toLocaleString()} AI Agents Available
          </div>
          <h1 style={{ fontSize:'clamp(28px,4vw,42px)', fontWeight:800, margin:'0 0 12px', letterSpacing:'-0.03em', fontFamily: 'var(--font-display)' }}>
            Deploy AI agents for<br />
            <span style={{ color:'var(--app-accent)' }}>any business workflow</span>
          </h1>
          <p style={{ fontSize:15, color:'var(--app-text-3)', maxWidth:520, margin:'0 auto 28px', lineHeight:1.65 }}>
            Browse {total === null ? '' : `${total.toLocaleString()}+`} pre-built AI agents across 18 industries. Click any agent to open it in the visual canvas builder — no setup required.
          </p>

          {/* Search */}
          <div style={{ display:'flex', gap:8, maxWidth:480, margin:'0 auto' }}>
            <input
              value={searchInput}
              onChange={e => setSearchInput(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && handleSearch()}
              placeholder="Search agents... e.g. 'invoice processing'"
              style={{ flex:1, padding:'11px 16px', background:'var(--app-surface)', border:'1px solid color-mix(in srgb, var(--app-text) 10%, transparent)', borderRadius:10, color:'var(--app-text)', fontSize:14, outline:'none', fontFamily:'inherit' }}
            />
            <button onClick={handleSearch}
              style={{ padding:'11px 20px', background:'var(--app-accent)', border:'none', borderRadius:10, color:'var(--app-on-solid)', fontSize:14, fontWeight:600, cursor:'pointer' }}>
              Search
            </button>
          </div>
        </div>

        {/* Filters */}
        <div style={{ display:'flex', gap:6, flexWrap:'wrap', marginBottom:24, alignItems:'center' }}>
          {CATEGORIES.map(cat => (
            <button key={cat} onClick={() => handleCategory(cat)}
              style={{
                padding:'5px 13px', borderRadius:20, fontSize:11, fontWeight:600, cursor:'pointer', border:'1px solid',
                background: category === cat ? 'var(--app-accent)' : 'transparent',
                borderColor: category === cat ? 'var(--app-accent)' : 'color-mix(in srgb, var(--app-text) 8%, transparent)',
                color: category === cat ? 'var(--app-on-solid)' : 'var(--app-text-3)',
                transition: 'all 0.15s',
              }}>
              {cat}
            </button>
          ))}
          <button onClick={() => { setFeatured(!featured); setPage(1) }}
            style={{
              marginLeft:'auto', padding:'5px 13px', borderRadius:20, fontSize:11, fontWeight:600, cursor:'pointer', border:'1px solid',
              background: featured ? 'rgba(245,158,11,0.1)' : 'transparent',
              borderColor: featured ? 'rgba(245,158,11,0.4)' : 'color-mix(in srgb, var(--app-text) 8%, transparent)',
              color: featured ? 'var(--app-warn)' : 'var(--app-text-3)',
            }}>
            ⭐ Featured
          </button>
        </div>

        {/* Stats */}
        <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', marginBottom:20 }}>
          <span style={{ fontSize:12, color:'var(--app-text-3)' }}>
            {loading ? 'Loading...' : `${(total ?? 0).toLocaleString()} agents${search ? ` matching "${search}"` : ''}${category !== 'All' ? ` in ${category}` : ''}`}
          </span>
          <div style={{ display:'flex', gap:12, fontSize:11, color:'var(--app-text-3)' }}>
            <span style={{ display:'flex', alignItems:'center', gap:4 }}>
              <span style={{ width:7, height:7, borderRadius:'50%', background:'var(--app-violet)', display:'inline-block' }}/>Enterprise
            </span>
            <span style={{ display:'flex', alignItems:'center', gap:4 }}>
              <span style={{ width:7, height:7, borderRadius:'50%', background:'var(--app-ok)', display:'inline-block' }}/>Growth
            </span>
          </div>
        </div>

        {/* Grid */}
        {loading ? (
          <div style={{ display:'grid', gridTemplateColumns:'repeat(auto-fill,minmax(320px,1fr))', gap:12 }}>
            {Array(12).fill(0).map((_,i) => (
              <div key={i} style={{ height:180, background:'var(--app-surface)', borderRadius:14, border:'1px solid color-mix(in srgb, var(--app-text) 6%, transparent)', animation:'pulse 1.5s ease-in-out infinite' }}/>
            ))}
          </div>
        ) : agents.length === 0 ? (
          <div style={{ textAlign:'center', padding:'80px 0', color:'var(--app-text-3)' }}>
            <div style={{ fontSize:40, marginBottom:12 }}>🤖</div>
            <div style={{ fontSize:16, fontWeight:600, marginBottom:8, color:'var(--app-text-2)' }}>No agents found</div>
            <div style={{ fontSize:13 }}>Try a different search or category</div>
          </div>
        ) : (
          <div style={{ display:'grid', gridTemplateColumns:'repeat(auto-fill,minmax(320px,1fr))', gap:12 }}>
            {agents.map(agent => (
              <div key={agent.id}
                style={{ background:'var(--app-surface)', border:'1px solid color-mix(in srgb, var(--app-text) 7%, transparent)', borderRadius:14, padding:20, cursor:'pointer', transition:'all 0.15s', position:'relative', display:'flex', flexDirection:'column' }}
                onMouseEnter={e => { (e.currentTarget as HTMLDivElement).style.borderColor='rgba(14,165,233,0.25)'; (e.currentTarget as HTMLDivElement).style.transform='translateY(-2px)'; (e.currentTarget as HTMLDivElement).style.boxShadow='0 8px 32px color-mix(in srgb, var(--app-bg) 30%, transparent)' }}
                onMouseLeave={e => { (e.currentTarget as HTMLDivElement).style.borderColor='color-mix(in srgb, var(--app-text) 7%, transparent)'; (e.currentTarget as HTMLDivElement).style.transform='none'; (e.currentTarget as HTMLDivElement).style.boxShadow='none' }}
              >
                {agent.is_featured && (
                  <div style={{ position:'absolute', top:12, right:12, fontSize: 11, fontWeight:700, color:'var(--app-warn)', background:'rgba(245,158,11,0.1)', border:'1px solid rgba(245,158,11,0.2)', borderRadius:10, padding:'2px 8px', letterSpacing:'0.05em' }}>
                    FEATURED
                  </div>
                )}

                {/* Agent header */}
                <div style={{ display:'flex', alignItems:'flex-start', gap:12, marginBottom:12 }}>
                  {(() => { const ci = CATEGORY_ICON[agent.category] || { emoji: '🤖', color: 'var(--app-accent)' }; return (
                  <div style={{ width:40, height:40, borderRadius:10, background:`color-mix(in srgb, ${ci.color} 7%, transparent)`, border:`1px solid color-mix(in srgb, ${ci.color} 15%, transparent)`, display:'flex', alignItems:'center', justifyContent:'center', fontSize:20, flexShrink:0 }}>
                    {ci.emoji}
                  </div>
                  ) })()}
                  <div style={{ flex:1, minWidth:0 }}>
                    <div style={{ fontSize:14, fontWeight:700, color:'var(--app-text)', marginBottom:3, lineHeight:1.3 }}>{agent.name}</div>
                    <div style={{ fontSize:11, color:'var(--app-text-3)' }}>{agent.agent_id} · {agent.category}</div>
                  </div>
                </div>

                <div style={{ fontSize:12, color:'var(--app-text-2)', marginBottom:10, lineHeight:1.55, flex:1, display:'-webkit-box', WebkitLineClamp:2, WebkitBoxOrient:'vertical', overflow:'hidden' }}>
                  {agent.problem}
                </div>

                <div style={{ fontSize:11, color:'var(--app-text-3)', marginBottom:16, display:'-webkit-box', WebkitLineClamp:1, WebkitBoxOrient:'vertical', overflow:'hidden' }}>
                  → {agent.outcome}
                </div>

                <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', marginTop:'auto' }}>
                  <span style={{ fontSize: 11, fontWeight:700, padding:'2px 8px', borderRadius:10, background:`${COMPLEXITY_COLOR[agent.complexity] || 'var(--app-accent)'}15`, color:COMPLEXITY_COLOR[agent.complexity] || 'var(--app-accent)', border:`1px solid ${COMPLEXITY_COLOR[agent.complexity] || 'var(--app-accent)'}30` }}>
                    {agent.complexity}
                  </span>
                  <button
                    onClick={() => handleOpenAgent(agent.agent_id)}
                    disabled={openingId === agent.agent_id}
                    style={{ fontSize:12, fontWeight:700, color: openingId === agent.agent_id ? 'var(--app-text-3)' : 'var(--app-accent)', border:`1px solid ${openingId === agent.agent_id ? 'color-mix(in srgb, var(--app-text) 8%, transparent)' : 'rgba(14,165,233,0.3)'}`, borderRadius:8, background: openingId === agent.agent_id ? 'transparent' : 'rgba(14,165,233,0.08)', padding:'6px 14px', cursor: openingId === agent.agent_id ? 'wait' : 'pointer', transition:'all 0.15s', display:'flex', alignItems:'center', gap:5 }}>
                    {openingId === agent.agent_id
                      ? <><div style={{ width:10, height:10, border:'1.5px solid rgba(14,165,233,0.3)', borderTopColor:'var(--app-accent)', borderRadius:'50%', animation:'spin 0.8s linear infinite' }} />Opening...</>
                      : 'Open in Canvas →'
                    }
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Pagination */}
        {(total ?? 0) > 24 && (
          <div style={{ display:'flex', justifyContent:'center', alignItems:'center', gap:8, marginTop:32 }}>
            <button onClick={() => setPage(p => Math.max(1,p-1))} disabled={page === 1}
              style={{ padding:'8px 16px', borderRadius:8, border:'1px solid color-mix(in srgb, var(--app-text) 8%, transparent)', background:'transparent', color: page===1 ? 'var(--app-text-3)' : 'var(--app-text)', cursor: page===1 ? 'not-allowed':'pointer', fontSize:13 }}>
              ← Prev
            </button>
            <span style={{ fontSize:13, color:'var(--app-text-3)' }}>Page {page} of {Math.ceil((total ?? 0)/24)}</span>
            <button onClick={() => setPage(p => p+1)} disabled={page >= Math.ceil((total ?? 0)/24)}
              style={{ padding:'8px 16px', borderRadius:8, border:'1px solid color-mix(in srgb, var(--app-text) 8%, transparent)', background:'transparent', color: page>=Math.ceil((total ?? 0)/24) ? 'var(--app-text-3)' : 'var(--app-text)', cursor: page>=Math.ceil((total ?? 0)/24) ? 'not-allowed':'pointer', fontSize:13 }}>
              Next →
            </button>
          </div>
        )}
      </div>

      <style>{`
        
        @keyframes pulse{0%,100%{opacity:1}50%{opacity:0.4}}
        @keyframes spin{to{transform:rotate(360deg)}}
        input::placeholder{color:var(--app-text-3)}
      `}</style>
    <Footer />
    </div>
  )
}

