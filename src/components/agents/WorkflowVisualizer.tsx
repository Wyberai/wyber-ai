'use client'

interface WorkflowStep {
  id: string; type: 'trigger' | 'action' | 'condition' | 'ai'; label: string; tool?: string; color: string
}
interface Props { agentName: string; requiredTools: string; complexity: string }

function inferWorkflow(name: string, tools: string, complexity: string): WorkflowStep[] {
  const t = (tools || '').toLowerCase(); const n = name.toLowerCase()
  const steps: WorkflowStep[] = []

  if (t.includes('slack')) steps.push({ id:'t', type:'trigger', label:'New message in Slack', tool:'Slack', color:'#E01E5A' })
  else if (t.includes('gmail') || t.includes('email')) steps.push({ id:'t', type:'trigger', label:'New email received', tool:'Gmail', color:'#EA4335' })
  else if (n.includes('daily') || n.includes('morning') || n.includes('brief')) steps.push({ id:'t', type:'trigger', label:'Scheduled: Every day 7AM', tool:'Schedule', color:'var(--app-violet)' })
  else steps.push({ id:'t', type:'trigger', label:'Webhook trigger', tool:'Webhook', color:'var(--app-violet)' })

  steps.push({ id:'ai', type:'ai', label:'WyberCode AI analyzes & decides', tool:'WyberCode AI', color:'var(--app-violet)' })

  if (t.includes('hubspot') || t.includes('salesforce')) steps.push({ id:'crm', type:'action', label:'Update CRM record', tool:'HubSpot', color:'#FF7A59' })
  if (t.includes('airtable')) steps.push({ id:'db', type:'action', label:'Log to Airtable', tool:'Airtable', color:'#18BFFF' })
  if (t.includes('notion')) steps.push({ id:'notion', type:'action', label:'Update Notion database', tool:'Notion', color:'var(--app-text)' })
  if (complexity === 'Enterprise') steps.push({ id:'cond', type:'condition', label:'Branch: if score ≥ threshold', tool:'Branch', color:'var(--app-warn)' })

  if (t.includes('slack')) steps.push({ id:'n', type:'action', label:'Notify owner in Slack', tool:'Slack', color:'#E01E5A' })
  else steps.push({ id:'n', type:'action', label:'Send email notification', tool:'Email', color:'#EA4335' })

  steps.push({ id:'log', type:'action', label:'Log to execution history', tool:'WyberAi', color:'var(--app-ok)' })
  return steps
}

const ICONS: Record<string,string> = { trigger:'⚡', ai:'🤖', action:'▶', condition:'◆' }

export function WorkflowVisualizer({ agentName, requiredTools, complexity }: Props) {
  const steps = inferWorkflow(agentName, requiredTools, complexity)
  return (
    <div style={{ background: 'var(--app-surface)', border:'1px solid color-mix(in srgb, var(--app-text) 6%, transparent)', borderRadius:12, padding:20 }}>
      <div style={{ fontSize:11, fontWeight:700, color:'var(--app-text-3)', letterSpacing:'0.08em', textTransform:'uppercase', marginBottom:16 }}>Automation Flow</div>
      {steps.map((step, i) => (
        <div key={step.id}>
          <div style={{ display:'flex', alignItems:'center', gap:10 }}>
            <div style={{ width:30, height:30, borderRadius:'50%', flexShrink:0, background:`color-mix(in srgb, ${step.color} 9%, transparent)`, border:`1.5px solid color-mix(in srgb, ${step.color} 25%, transparent)`, display:'flex', alignItems:'center', justifyContent:'center', fontSize:12 }}>{ICONS[step.type]}</div>
            <div style={{ flex:1 }}>
              <div style={{ fontSize:12, fontWeight:600, color:'var(--app-text-2)' }}>{step.label}</div>
              <div style={{ fontSize: 11, color:step.color, fontWeight:700, marginTop:1 }}>{step.type.toUpperCase()} · {step.tool}</div>
            </div>
          </div>
          {i < steps.length-1 && <div style={{ width:1, height:12, background:'color-mix(in srgb, var(--app-text) 7%, transparent)', marginLeft:15, marginTop:2, marginBottom:2 }}/>}
        </div>
      ))}
      <div style={{ marginTop:14, paddingTop:10, borderTop:'1px solid color-mix(in srgb, var(--app-text) 4%, transparent)', fontSize: 11, color:'var(--app-text-3)' }}>
        {steps.length} steps · Full visual builder coming soon
      </div>
    </div>
  )
}
