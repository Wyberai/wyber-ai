'use client'
// A line saying who else has the project open, so two people do not change it over each other without knowing.
import { useEffect, useState } from 'react'
import { useT } from '@/lib/i18n/useT'
import { EDITOR_CHATPANEL_STRINGS } from '@/lib/i18n/dict/editor-chatpanel'
import { createClient } from '@/lib/supabase/client'
import { initialsOf, others, type Seen } from '@/lib/presence'

export function AlsoHere({ projectId }: { projectId: string }) {
  const t = useT(EDITOR_CHATPANEL_STRINGS)
  const [seen, setSeen] = useState<Seen[]>([])
  useEffect(() => {
    const supabase = createClient()
    const mine = crypto.randomUUID()
    let channel: ReturnType<typeof supabase.channel> | null = null
    let left = false
    supabase.auth.getUser().then(({ data }) => {
      if (left || !data.user) return
      const joined = supabase.channel(`project-presence:${projectId}`, { config: { presence: { key: mine } } })
      channel = joined
      joined.on('presence', { event: 'sync' }, () => setSeen(others(joined.presenceState() as Record<string, unknown[]>, mine)))
        .subscribe(status => { if (status === 'SUBSCRIBED') void joined.track({ initials: initialsOf((data.user!.user_metadata?.full_name as string) || data.user!.email) }) })
    }).catch(() => {})
    return () => { left = true; setSeen([]); if (channel) void supabase.removeChannel(channel) }
  }, [projectId])
  if (!seen.length) return null
  return (
    <div role="status" style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '4px 10px', borderBottom: '1px solid var(--ide-border)', fontSize: 12, color: 'var(--ide-text3)', flexShrink: 0 }}>
      <span>{t('alsoHere')}</span>
      {seen.map(p => <span key={p.id} style={{ border: '1px solid var(--ide-border)', borderRadius: 999, padding: '1px 7px', color: 'var(--ide-text2)', fontWeight: 700 }}>{p.initials}</span>)}
    </div>
  )
}
