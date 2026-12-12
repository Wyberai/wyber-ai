'use client'
import { useEffect } from 'react'
import { registerSiteTools } from '@/lib/agent-ready/webmcp'

// Offers a published app's actions to an assistant working in this browser (WebMCP). Does nothing, and fetches nothing, unless the
// browser has WebMCP, so ordinary visitors never pay for it. The app itself runs in a frame; this page is the one the assistant sees.
export default function AgentTools({ slug }: { slug: string }) {
  useEffect(() => {
    const mc = (navigator as unknown as { modelContext?: unknown }).modelContext
    if (!mc) return
    let live = true
    fetch(`/app/${encodeURIComponent(slug)}/agent-actions.json`)
      .then(r => (r.ok ? r.json() : null))
      .then(m => {
        if (!live || !m?.agent?.endpoint || !Array.isArray(m.actions)) return
        // Imported late: the tool shapes are only needed here.
        import('@/lib/agent-ready/tools').then(({ toolsOf }) => {
          if (live) registerSiteTools(mc as never, toolsOf(m), m.agent.endpoint, (u, i) => fetch(u, i))
        })
      })
      .catch(() => {})
    return () => { live = false }
  }, [slug])
  return null
}
