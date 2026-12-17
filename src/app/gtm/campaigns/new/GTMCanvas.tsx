'use client'
import { useCallback, useState, useRef } from 'react'
import {
  ReactFlow, Background, Controls, BackgroundVariant,
  NodeProps, Handle, Position, Panel, useNodesState, useEdgesState, addEdge, Connection,
} from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import Link from 'next/link'
import { WyberLogo } from '@/components/shared/WyberLogo'
import { useRouter } from 'next/navigation'

const s = {
  bg: 'var(--app-bg)', card: 'var(--app-surface)', border: 'color-mix(in srgb, var(--app-text) 7%, transparent)',
  text: 'var(--app-text)', muted: 'var(--app-text-3)', dim: 'var(--app-text-3)',
  sky: 'var(--app-accent)', orange: 'var(--app-warn)', green: '#10b981', violet: 'var(--app-violet)', yellow: 'var(--app-warn)',
}

// ─── Node type colours ────────────────────────────────────────────────────────
const NODE_COLORS: Record<string, string> = {
  audience: 'var(--app-violet)', enrich: 'var(--app-accent)', filter: 'var(--app-text-3)',
  email: '#10b981', call: 'var(--app-warn)', linkedin: '#0077b5',
  wait: 'var(--app-text-3)', branch: 'var(--app-warn)', crm: 'var(--app-bad)',
  sdr_employee: 'var(--app-accent)', suppress: 'var(--app-bad)', notify: 'var(--app-violet)',
  // Intelligence nodes
  ab_test: '#ec4899', meeting: 'var(--app-accent)', intent: 'var(--app-warn)',
  lead_score: 'var(--app-ok)', warmup: 'var(--app-accent)', personalize: 'var(--app-violet)',
  visitor: '#06b6d4',
}

// ─── Generic GTM node ─────────────────────────────────────────────────────────
function GTMNode({ data, selected }: NodeProps) {
  const color = NODE_COLORS[data.type as string] || s.sky
  const d = data as any
  return (
    <div style={{
      background: s.card, border: `1.5px solid ${selected ? color : `color-mix(in srgb, ${color} 31%, transparent)`}`,
      borderRadius: 10, minWidth: 180, boxShadow: selected ? `0 0 0 2px color-mix(in srgb, ${color} 19%, transparent)` : '0 2px 12px color-mix(in srgb, var(--app-bg) 50%, transparent)',
      fontFamily: 'var(--font-display)',
    }}>
      <Handle type="target" position={Position.Top} style={{ background: color, border: 'none', width: 10, height: 10 }} />
      <div style={{ padding: '10px 14px 8px', borderBottom: `1px solid color-mix(in srgb, var(--app-text) 5%, transparent)`, display: 'flex', alignItems: 'center', gap: 8, background: `color-mix(in srgb, ${color} 8%, transparent)`, borderRadius: '8px 8px 0 0' }}>
        <span style={{ fontSize: 16 }}>{d.icon}</span>
        <span style={{ fontSize: 12, fontWeight: 700, color: `color-mix(in srgb, ${color} 55%, var(--app-text))` }}>{d.label}</span>
      </div>
      <div style={{ padding: '8px 14px 12px', fontSize: 11, color: s.muted, lineHeight: 1.5 }}>
        {d.subtitle && <div style={{ color: 'var(--app-text)', fontWeight: 600, marginBottom: 2 }}>{d.subtitle}</div>}
        {d.description && <div>{d.description}</div>}
        {d.type === 'wait' && d.days && <div style={{ color, fontWeight: 700 }}>Wait {d.days} days</div>}
        {d.creditCost && <div style={{ marginTop: 4, fontSize: 11, color: s.yellow, fontWeight: 600 }}>{d.creditCost}</div>}
      </div>
      {/* Branch node gets three bottom ports */}
      {d.type === 'branch' ? (
        <div style={{ display: 'flex', justifyContent: 'space-around', padding: '6px 12px 10px', borderTop: `1px solid color-mix(in srgb, var(--app-text) 5%, transparent)` }}>
          {['Replied', 'Hot lead', 'No signal'].map((label, i) => {
            const portColors = [s.green, s.yellow, 'var(--app-bad)']
            return (
              <div key={label} style={{ textAlign: 'center' }}>
                <Handle type="source" position={Position.Bottom} id={`branch-${i}`} style={{ position: 'static', background: portColors[i], border: 'none', width: 8, height: 8, borderRadius: '50%', display: 'inline-block', marginBottom: 2 }} />
                <div style={{ fontSize: 11, color: s.dim }}>{label}</div>
              </div>
            )
          })}
        </div>
      ) : (
        <Handle type="source" position={Position.Bottom} style={{ background: color, border: 'none', width: 10, height: 10 }} />
      )}
    </div>
  )
}

const nodeTypes = { gtm: GTMNode }

// ─── Default starter canvas ───────────────────────────────────────────────────
const defaultNodes: any[] = [
  { id: '1', type: 'gtm', position: { x: 280, y: 60 }, data: { type: 'audience', icon: '🎯', label: 'ICP Segment', subtitle: 'Click to define', description: 'Set your target audience from ICP' } },
  { id: '2', type: 'gtm', position: { x: 280, y: 210 }, data: { type: 'enrich', icon: '🔍', label: 'Enrich leads', subtitle: 'via Apollo', description: 'Pull contacts matching ICP', creditCost: '2 credits per contact' } },
  { id: '3', type: 'gtm', position: { x: 280, y: 360 }, data: { type: 'email', icon: '✉️', label: 'Email — Day 0', subtitle: 'AI-generated intro', description: 'Personalised cold email', creditCost: '1 credit per email' } },
  { id: '4', type: 'gtm', position: { x: 280, y: 510 }, data: { type: 'wait', icon: '⏳', label: 'Wait', days: 3 } },
  { id: '5', type: 'gtm', position: { x: 280, y: 640 }, data: { type: 'email', icon: '✉️', label: 'Follow-up — Day 3', subtitle: 'Soft nudge', description: 'Reference email 1' } },
  { id: '6', type: 'gtm', position: { x: 280, y: 790 }, data: { type: 'branch', icon: '⑂', label: 'Any signal?' } },
]

const defaultEdges: any[] = [
  { id: 'e1-2', source: '1', target: '2', type: 'smoothstep', style: { stroke: '#8b5cf650', strokeWidth: 1.5 } },
  { id: 'e2-3', source: '2', target: '3', type: 'smoothstep', style: { stroke: '#0EA5E950', strokeWidth: 1.5 } },
  { id: 'e3-4', source: '3', target: '4', type: 'smoothstep', style: { stroke: '#10b98150', strokeWidth: 1.5 } },
  { id: 'e4-5', source: '4', target: '5', type: 'smoothstep', style: { stroke: '#52525b50', strokeWidth: 1.5 } },
  { id: 'e5-6', source: '5', target: '6', type: 'smoothstep', style: { stroke: '#10b98150', strokeWidth: 1.5 } },
]

const SIDEBAR_NODES = [
  { group: 'Audience', items: [
    { type: 'audience', icon: '🎯', label: 'ICP Segment' },
    { type: 'intent', icon: '📡', label: 'Intent signal', creditCost: '1cr/lead' },
    { type: 'visitor', icon: '👁', label: 'Site visitor' },
    { type: 'enrich', icon: '🔍', label: 'Enrich leads' },
    { type: 'lead_score', icon: '⭐', label: 'Lead score' },
    { type: 'filter', icon: '⚗️', label: 'Filter' },
  ]},
  { group: 'Outreach', items: [
    { type: 'warmup', icon: '🔥', label: 'Email warmup' },
    { type: 'email', icon: '✉️', label: 'Email step' },
    { type: 'ab_test', icon: '🧪', label: 'A/B test' },
    { type: 'personalize', icon: '✨', label: 'AI personalise' },
    { type: 'call', icon: '📞', label: 'Call step', creditCost: '2cr/call' },
    { type: 'linkedin', icon: '💼', label: 'LinkedIn DM' },
    { type: 'meeting', icon: '📅', label: 'Book meeting' },
    { type: 'wait', icon: '⏳', label: 'Wait' },
    { type: 'branch', icon: '⑂', label: 'Branch' },
  ]},
  { group: 'Actions', items: [
    { type: 'sdr_employee', icon: '👤', label: 'SDR Employee' },
    { type: 'crm', icon: '🔗', label: 'CRM sync' },
    { type: 'notify', icon: '🔔', label: 'Notify me' },
    { type: 'suppress', icon: '⛔', label: 'Suppress' },
  ]},
]

export default function GTMCanvas() {
  const router = useRouter()
  const [nodes, setNodes, onNodesChange] = useNodesState(defaultNodes)
  const [edges, setEdges, onEdgesChange] = useEdgesState(defaultEdges)
  const [campaignName, setCampaignName] = useState('New Campaign')
  const [saving, setSaving] = useState(false)
  const [aiLoading, setAiLoading] = useState(false)
  const [selectedNode, setSelectedNode] = useState<any>(null)
  const idRef = useRef(100)

  const onConnect = useCallback((params: Connection) => {
    setEdges(eds => addEdge({ ...params, type: 'smoothstep', style: { stroke: '#ffffff20', strokeWidth: 1.5 } }, eds))
  }, [setEdges])

  function addNode(item: any) {
    const id = String(++idRef.current)
    const newNode: any = {
      id,
      type: 'gtm',
      position: { x: 250 + Math.random() * 100, y: 200 + Math.random() * 200 },
      data: { type: item.type, icon: item.icon, label: item.label, subtitle: 'Configure this step', description: '' },
    }
    setNodes(ns => [...ns, newNode])
  }

  function removeNode(id: string) {
    setNodes(ns => ns.filter(n => n.id !== id))
    setEdges(es => es.filter(e => e.source !== id && e.target !== id))
    if (selectedNode?.id === id) setSelectedNode(null)
  }

  async function generateAI() {
    setAiLoading(true)
    const res = await fetch('/api/gtm/generate-canvas', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ campaign_name: campaignName }) })
    const data = await res.json()
    if (data.nodes) { setNodes(data.nodes); setEdges(data.edges || []) }
    setAiLoading(false)
  }

  async function saveCampaign() {
    setSaving(true)
    const res = await fetch('/api/gtm/campaigns', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: campaignName, canvas: { nodes, edges }, status: 'draft' }),
    })
    const data = await res.json()
    setSaving(false)
    if (data.id) router.push(`/gtm/campaigns/${data.id}`)
  }

  const estimatedCredits = nodes.filter(n => (n.data as any).creditCost).length * 50

  return (
    <div style={{ height: '100vh', display: 'flex', flexDirection: 'column', background: s.bg, fontFamily: 'var(--font-display)' }}>
      {/* Toolbar */}
      <div style={{ height: 52, background: s.card, borderBottom: `1px solid ${s.border}`, display: 'flex', alignItems: 'center', padding: '0 16px', gap: 10, flexShrink: 0, zIndex: 10 }}>
        <Link href="/gtm" style={{ display: 'flex', alignItems: 'center', gap: 6, textDecoration: 'none', color: 'inherit', marginRight: 8 }}><WyberLogo markSize={20} wordmarkSize={12} /></Link>
        <div style={{ width: 1, height: 24, background: s.border }} />
        <input
          value={campaignName}
          onChange={e => setCampaignName(e.target.value)}
          style={{ background: 'transparent', border: 'none', fontSize: 14, fontWeight: 700, color: s.text, outline: 'none', fontFamily: 'inherit', minWidth: 160 }}
        />
        <div style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 8 }}>
          {estimatedCredits > 0 && <div style={{ fontSize: 11, color: s.yellow, fontWeight: 600 }}>~{estimatedCredits} cr est.</div>}
          <button onClick={generateAI} disabled={aiLoading} style={{ padding: '7px 14px', borderRadius: 7, background: 'rgba(139,92,246,0.15)', border: '1px solid rgba(139,92,246,0.3)', color: 'var(--app-violet)', fontSize: 12, fontWeight: 700, cursor: 'pointer' }}>
            {aiLoading ? '✦ Generating...' : '✦ AI suggest flow'}
          </button>
          <Link href="/gtm/campaigns" style={{ padding: '7px 14px', borderRadius: 7, background: 'transparent', border: `1px solid ${s.border}`, color: s.muted, fontSize: 12, fontWeight: 600, textDecoration: 'none' }}>Cancel</Link>
          <button onClick={saveCampaign} disabled={saving} style={{ padding: '7px 16px', borderRadius: 7, background: s.orange, color: 'var(--app-on-solid)', fontSize: 12, fontWeight: 700, cursor: 'pointer', border: 'none' }}>
            {saving ? 'Saving...' : 'Save campaign →'}
          </button>
        </div>
      </div>

      <div style={{ flex: 1, display: 'flex', overflow: 'hidden' }}>
        {/* Sidebar */}
        <div style={{ width: 176, background: 'var(--app-surface)', borderRight: `1px solid ${s.border}`, overflowY: 'auto', padding: '12px 8px', flexShrink: 0 }}>
          {SIDEBAR_NODES.map(group => (
            <div key={group.group} style={{ marginBottom: 16 }}>
              <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--app-text-3)', letterSpacing: '0.1em', textTransform: 'uppercase', marginBottom: 6, paddingLeft: 4 }}>{group.group}</div>
              {group.items.map(item => (
                <button key={item.type} onClick={() => addNode(item)} style={{
                  display: 'flex', alignItems: 'center', gap: 8, width: '100%', padding: '7px 10px',
                  borderRadius: 7, marginBottom: 4, cursor: 'pointer', border: `1px solid color-mix(in srgb, ${NODE_COLORS[item.type] || s.sky} 19%, transparent)`,
                  background: `color-mix(in srgb, ${NODE_COLORS[item.type] || s.sky} 4%, transparent)`, color: `color-mix(in srgb, ${NODE_COLORS[item.type] || s.sky} 55%, var(--app-text))`,
                  fontSize: 11, fontWeight: 600, textAlign: 'left',
                }}>
                  <span style={{ fontSize: 14 }}>{item.icon}</span>{item.label}
                </button>
              ))}
            </div>
          ))}
          <div style={{ marginTop: 12, padding: '10px', borderRadius: 8, background: 'rgba(56,189,248,0.06)', border: '1px solid rgba(56,189,248,0.15)', fontSize: 11, color: 'var(--app-accent)', lineHeight: 1.5 }}>
            💡 Drag nodes onto the canvas to connect them. Click any node to edit.
          </div>
        </div>

        {/* Canvas */}
        <div style={{ flex: 1, position: 'relative' }}>
          <ReactFlow
            nodes={nodes}
            edges={edges}
            onNodesChange={onNodesChange}
            onEdgesChange={onEdgesChange}
            onConnect={onConnect}
            nodeTypes={nodeTypes}
            onNodeClick={(_, node) => setSelectedNode(node)}
            fitView
            style={{ background: s.bg }}
            defaultEdgeOptions={{ type: 'smoothstep' }}
          >
            <Background variant={BackgroundVariant.Dots} gap={24} size={1} color="color-mix(in srgb, var(--app-text) 4%, transparent)" />
            <Controls style={{ background: s.card, border: `1px solid ${s.border}`, borderRadius: 8 }} />
            <Panel position="bottom-center">
              <div style={{ background: 'color-mix(in srgb, var(--app-surface) 85%, transparent)', border: `1px solid ${s.border}`, borderRadius: 8, padding: '6px 14px', display: 'flex', gap: 16, fontSize: 11, color: s.dim, backdropFilter: 'blur(8px)' }}>
                <span>📤 {nodes.filter(n => (n.data as any).type === 'email').length} email steps</span>
                <span>📞 {nodes.filter(n => (n.data as any).type === 'call').length} call steps</span>
                <span>⑂ {nodes.filter(n => (n.data as any).type === 'branch').length} branches</span>
                <span style={{ color: s.yellow }}>⚡ ~{estimatedCredits} credits est.</span>
              </div>
            </Panel>
          </ReactFlow>
        </div>

        {/* Node editor panel */}
        {selectedNode && (
          <NodeEditor node={selectedNode} onClose={() => setSelectedNode(null)} onChange={(id, patch) => {
            setNodes(ns => ns.map(n => n.id === id ? { ...n, data: { ...n.data, ...patch } } : n))
          }} onDelete={(id) => removeNode(id)} />
        )}
      </div>
      <style>{` .react-flow__attribution{display:none!important;} input{color-scheme:dark;} textarea{color-scheme:dark;}`}</style>
    </div>
  )
}

function NodeEditor({ node, onClose, onChange, onDelete }: { node: any; onClose: () => void; onChange: (id: string, patch: any) => void; onDelete: (id: string) => void }) {
  const d = node.data as any
  const color = NODE_COLORS[d.type] || 'var(--app-accent)'
  const [aiGen, setAiGen] = useState(false)

  async function generateContent() {
    setAiGen(true)
    const res = await fetch('/api/gtm/sequence', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: d.type, step_label: d.label })
    })
    const data = await res.json()
    if (data.subject) onChange(node.id, { subtitle: data.subject, description: data.body })
    if (data.script) onChange(node.id, { description: data.script })
    setAiGen(false)
  }

  return (
    <div style={{ width: 280, background: s.card, borderLeft: `1px solid ${s.border}`, padding: '16px', overflowY: 'auto', flexShrink: 0, fontFamily: 'var(--font-display)' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
        <div style={{ fontSize: 13, fontWeight: 700, color }}>{d.icon} {d.label}</div>
        <button onClick={onClose} style={{ background: 'none', border: 'none', color: s.muted, cursor: 'pointer', fontSize: 16 }}>×</button>
      </div>

      {(d.type === 'email') && (
        <>
          <label style={{ display: 'block', fontSize: 11, color: s.muted, marginBottom: 4 }}>Subject line</label>
          <input value={d.subtitle || ''} onChange={e => onChange(node.id, { subtitle: e.target.value })} placeholder="Subject line..." style={{ width: '100%', background: 'var(--app-bg)', border: `1px solid ${s.border}`, borderRadius: 7, padding: '8px 10px', fontSize: 12, color: s.text, fontFamily: 'inherit', outline: 'none', marginBottom: 10 }} />
          <label style={{ display: 'block', fontSize: 11, color: s.muted, marginBottom: 4 }}>Email body</label>
          <textarea value={d.description || ''} onChange={e => onChange(node.id, { description: e.target.value })} placeholder="Email body..." rows={5} style={{ width: '100%', background: 'var(--app-bg)', border: `1px solid ${s.border}`, borderRadius: 7, padding: '8px 10px', fontSize: 12, color: s.text, fontFamily: 'inherit', outline: 'none', resize: 'vertical', marginBottom: 10 }} />
        </>
      )}

      {(d.type === 'call') && (
        <>
          <label style={{ display: 'block', fontSize: 11, color: s.muted, marginBottom: 4 }}>Call script / talking points</label>
          <textarea value={d.description || ''} onChange={e => onChange(node.id, { description: e.target.value })} placeholder="Hi {{first_name}}, I'm calling because..." rows={6} style={{ width: '100%', background: 'var(--app-bg)', border: `1px solid ${s.border}`, borderRadius: 7, padding: '8px 10px', fontSize: 12, color: s.text, fontFamily: 'inherit', outline: 'none', resize: 'vertical', marginBottom: 10 }} />
          <label style={{ display: 'block', fontSize: 11, color: s.muted, marginBottom: 4 }}>Target duration (min)</label>
          <input type="number" value={d.duration || 5} onChange={e => onChange(node.id, { duration: e.target.value })} style={{ width: '100%', background: 'var(--app-bg)', border: `1px solid ${s.border}`, borderRadius: 7, padding: '8px 10px', fontSize: 12, color: s.text, fontFamily: 'inherit', outline: 'none', marginBottom: 10 }} />
        </>
      )}

      {(d.type === 'wait') && (
        <>
          <label style={{ display: 'block', fontSize: 11, color: s.muted, marginBottom: 4 }}>Wait days</label>
          <input type="number" value={d.days || 3} onChange={e => onChange(node.id, { days: Number(e.target.value) })} style={{ width: '100%', background: 'var(--app-bg)', border: `1px solid ${s.border}`, borderRadius: 7, padding: '8px 10px', fontSize: 12, color: s.text, fontFamily: 'inherit', outline: 'none' }} />
        </>
      )}

      {(d.type === 'audience' || d.type === 'enrich') && (
        <>
          <label style={{ display: 'block', fontSize: 11, color: s.muted, marginBottom: 4 }}>Description</label>
          <textarea value={d.description || ''} onChange={e => onChange(node.id, { description: e.target.value })} rows={3} style={{ width: '100%', background: 'var(--app-bg)', border: `1px solid ${s.border}`, borderRadius: 7, padding: '8px 10px', fontSize: 12, color: s.text, fontFamily: 'inherit', outline: 'none', resize: 'vertical', marginBottom: 10 }} />
        </>
      )}

      {d.type === 'ab_test' && (
        <>
          <div style={{ fontSize: 11, color: s.muted, marginBottom: 8, lineHeight: 1.5 }}>Split traffic between two email variants. Wyber picks the winner after 48h by open rate.</div>
          <label style={{ display: 'block', fontSize: 11, color: s.muted, marginBottom: 4 }}>Variant A — subject</label>
          <input value={d.subject_a || ''} onChange={e => onChange(node.id, { subject_a: e.target.value })} placeholder="Subject A..." style={{ width: '100%', background: 'var(--app-bg)', border: `1px solid ${s.border}`, borderRadius: 7, padding: '8px 10px', fontSize: 12, color: s.text, fontFamily: 'inherit', outline: 'none', marginBottom: 8 }} />
          <label style={{ display: 'block', fontSize: 11, color: s.muted, marginBottom: 4 }}>Variant B — subject</label>
          <input value={d.subject_b || ''} onChange={e => onChange(node.id, { subject_b: e.target.value })} placeholder="Subject B..." style={{ width: '100%', background: 'var(--app-bg)', border: `1px solid ${s.border}`, borderRadius: 7, padding: '8px 10px', fontSize: 12, color: s.text, fontFamily: 'inherit', outline: 'none', marginBottom: 8 }} />
          <label style={{ display: 'block', fontSize: 11, color: s.muted, marginBottom: 4 }}>Split ratio</label>
          <select value={d.split || '50/50'} onChange={e => onChange(node.id, { split: e.target.value })} style={{ width: '100%', background: 'var(--app-bg)', border: `1px solid ${s.border}`, borderRadius: 7, padding: '8px 10px', fontSize: 12, color: s.text, fontFamily: 'inherit', outline: 'none', marginBottom: 8 }}>
            <option>50/50</option><option>70/30</option><option>80/20</option>
          </select>
          <label style={{ display: 'block', fontSize: 11, color: s.muted, marginBottom: 4 }}>Pick winner after (hrs)</label>
          <input type="number" value={d.winner_after_hours || 48} onChange={e => onChange(node.id, { winner_after_hours: Number(e.target.value) })} style={{ width: '100%', background: 'var(--app-bg)', border: `1px solid ${s.border}`, borderRadius: 7, padding: '8px 10px', fontSize: 12, color: s.text, fontFamily: 'inherit', outline: 'none' }} />
        </>
      )}

      {d.type === 'meeting' && (
        <>
          <div style={{ fontSize: 11, color: s.muted, marginBottom: 8, lineHeight: 1.5 }}>Insert a meeting booking link into the sequence. Wyber detects clicks and marks the lead as converted.</div>
          <label style={{ display: 'block', fontSize: 11, color: s.muted, marginBottom: 4 }}>Calendly / booking URL</label>
          <input value={d.booking_url || ''} onChange={e => onChange(node.id, { booking_url: e.target.value })} placeholder="https://calendly.com/yourname/30min" style={{ width: '100%', background: 'var(--app-bg)', border: `1px solid ${s.border}`, borderRadius: 7, padding: '8px 10px', fontSize: 12, color: s.text, fontFamily: 'inherit', outline: 'none', marginBottom: 8 }} />
          <label style={{ display: 'block', fontSize: 11, color: s.muted, marginBottom: 4 }}>CTA button text</label>
          <input value={d.cta_text || 'Book a 30-min call →'} onChange={e => onChange(node.id, { cta_text: e.target.value })} style={{ width: '100%', background: 'var(--app-bg)', border: `1px solid ${s.border}`, borderRadius: 7, padding: '8px 10px', fontSize: 12, color: s.text, fontFamily: 'inherit', outline: 'none' }} />
        </>
      )}

      {d.type === 'intent' && (
        <>
          <div style={{ fontSize: 11, color: s.muted, marginBottom: 8, lineHeight: 1.5 }}>Trigger outreach when a buying signal fires — hiring in relevant roles, new funding, or tech stack change.</div>
          <label style={{ display: 'block', fontSize: 11, color: s.muted, marginBottom: 4 }}>Signal type</label>
          <select value={d.signal_type || 'job_posting'} onChange={e => onChange(node.id, { signal_type: e.target.value })} style={{ width: '100%', background: 'var(--app-bg)', border: `1px solid ${s.border}`, borderRadius: 7, padding: '8px 10px', fontSize: 12, color: s.text, fontFamily: 'inherit', outline: 'none', marginBottom: 8 }}>
            <option value="job_posting">Job posting (hiring signal)</option>
            <option value="funding">New funding round</option>
            <option value="tech_change">Tech stack change</option>
            <option value="g2_review">G2 / Capterra review posted</option>
            <option value="linkedin_engage">LinkedIn engagement spike</option>
          </select>
          <label style={{ display: 'block', fontSize: 11, color: s.muted, marginBottom: 4 }}>Keywords to watch</label>
          <input value={d.keywords || ''} onChange={e => onChange(node.id, { keywords: e.target.value })} placeholder="e.g. sales engineer, GTM, RevOps" style={{ width: '100%', background: 'var(--app-bg)', border: `1px solid ${s.border}`, borderRadius: 7, padding: '8px 10px', fontSize: 12, color: s.text, fontFamily: 'inherit', outline: 'none' }} />
        </>
      )}

      {d.type === 'lead_score' && (
        <>
          <div style={{ fontSize: 11, color: s.muted, marginBottom: 8, lineHeight: 1.5 }}>Score each lead 0–100 based on fit + engagement. Only route leads above the threshold to the next step.</div>
          <label style={{ display: 'block', fontSize: 11, color: s.muted, marginBottom: 4 }}>Score threshold (min to pass)</label>
          <input type="number" min={0} max={100} value={d.threshold || 60} onChange={e => onChange(node.id, { threshold: Number(e.target.value) })} style={{ width: '100%', background: 'var(--app-bg)', border: `1px solid ${s.border}`, borderRadius: 7, padding: '8px 10px', fontSize: 12, color: s.text, fontFamily: 'inherit', outline: 'none', marginBottom: 8 }} />
          <label style={{ display: 'block', fontSize: 11, color: s.muted, marginBottom: 4 }}>Scoring factors</label>
          {['ICP title match', 'Company size fit', 'Email opened', 'Visited website', 'Intent signal fired'].map(f => (
            <label key={f} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 11, color: s.muted, marginBottom: 6, cursor: 'pointer' }}>
              <input type="checkbox" defaultChecked style={{ accentColor: color }} />
              {f}
            </label>
          ))}
        </>
      )}

      {d.type === 'warmup' && (
        <>
          <div style={{ fontSize: 11, color: s.muted, marginBottom: 8, lineHeight: 1.5 }}>Check domain health before sending. Wyber verifies SPF/DKIM/DMARC and warns if inbox placement is at risk.</div>
          <label style={{ display: 'block', fontSize: 11, color: s.muted, marginBottom: 4 }}>Sending domain</label>
          <input value={d.domain || ''} onChange={e => onChange(node.id, { domain: e.target.value })} placeholder="mail.yourcompany.com" style={{ width: '100%', background: 'var(--app-bg)', border: `1px solid ${s.border}`, borderRadius: 7, padding: '8px 10px', fontSize: 12, color: s.text, fontFamily: 'inherit', outline: 'none', marginBottom: 8 }} />
          <label style={{ display: 'block', fontSize: 11, color: s.muted, marginBottom: 4 }}>Daily send cap (recommended: start low)</label>
          <input type="number" value={d.daily_cap || 50} onChange={e => onChange(node.id, { daily_cap: Number(e.target.value) })} style={{ width: '100%', background: 'var(--app-bg)', border: `1px solid ${s.border}`, borderRadius: 7, padding: '8px 10px', fontSize: 12, color: s.text, fontFamily: 'inherit', outline: 'none' }} />
        </>
      )}

      {d.type === 'visitor' && (
        <>
          <div style={{ fontSize: 11, color: s.muted, marginBottom: 8, lineHeight: 1.5 }}>De-anonymise website visitors. Add the Wyber tracking pixel to your site and trigger sequences when target companies visit.</div>
          <div style={{ background: 'var(--app-bg)', border: `1px solid ${s.border}`, borderRadius: 7, padding: '10px 12px', marginBottom: 8 }}>
            <div style={{ fontSize: 11, color: 'var(--app-text-3)', marginBottom: 4 }}>Tracking pixel (paste into {'<head>'})</div>
            <code style={{ fontSize: 11, color: 'var(--app-accent)', wordBreak: 'break-all' }}>{'<script src="https://wyberai.com/pixel.js" data-key="YOUR_KEY"></script>'}</code>
          </div>
          <label style={{ display: 'block', fontSize: 11, color: s.muted, marginBottom: 4 }}>Min pages visited before trigger</label>
          <input type="number" value={d.min_pages || 2} onChange={e => onChange(node.id, { min_pages: Number(e.target.value) })} style={{ width: '100%', background: 'var(--app-bg)', border: `1px solid ${s.border}`, borderRadius: 7, padding: '8px 10px', fontSize: 12, color: s.text, fontFamily: 'inherit', outline: 'none' }} />
        </>
      )}

      {d.type === 'personalize' && (
        <>
          <div style={{ fontSize: 11, color: s.muted, marginBottom: 8, lineHeight: 1.5 }}>AI rewrites each email using the lead's LinkedIn bio, recent posts, company news, and job title — before sending.</div>
          <label style={{ display: 'block', fontSize: 11, color: s.muted, marginBottom: 4 }}>Personalisation sources</label>
          {['LinkedIn profile', 'Recent LinkedIn posts', 'Company news (last 30d)', 'Job title & department', 'Tech stack'].map(f => (
            <label key={f} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 11, color: s.muted, marginBottom: 6, cursor: 'pointer' }}>
              <input type="checkbox" defaultChecked style={{ accentColor: color }} />
              {f}
            </label>
          ))}
          <label style={{ display: 'block', fontSize: 11, color: s.muted, marginTop: 8, marginBottom: 4 }}>Personalisation tone</label>
          <select value={d.tone || 'concise'} onChange={e => onChange(node.id, { tone: e.target.value })} style={{ width: '100%', background: 'var(--app-bg)', border: `1px solid ${s.border}`, borderRadius: 7, padding: '8px 10px', fontSize: 12, color: s.text, fontFamily: 'inherit', outline: 'none' }}>
            <option value="concise">Concise &amp; direct</option>
            <option value="friendly">Friendly &amp; warm</option>
            <option value="executive">Executive &amp; formal</option>
          </select>
        </>
      )}

      {(d.type === 'email' || d.type === 'call') && (
        <button onClick={generateContent} disabled={aiGen} style={{ width: '100%', padding: '9px', borderRadius: 8, background: 'rgba(139,92,246,0.15)', border: '1px solid rgba(139,92,246,0.3)', color: 'var(--app-violet)', fontSize: 12, fontWeight: 700, cursor: 'pointer', marginTop: 4 }}>
          {aiGen ? '✦ Generating...' : `✦ AI write ${d.type === 'call' ? 'script' : 'email'}`}
        </button>
      )}

      <button onClick={() => onDelete(node.id)} style={{ width: '100%', padding: '9px', borderRadius: 8, background: 'rgba(239,68,68,0.08)', border: '1px solid rgba(239,68,68,0.2)', color: 'var(--app-bad)', fontSize: 12, fontWeight: 600, cursor: 'pointer', marginTop: 12 }}>
        Delete this node
      </button>
    </div>
  )
}
