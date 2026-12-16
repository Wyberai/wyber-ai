'use client'
// The anti-runaway surface: self-heal hit the SAME error twice, so instead of
// silently burning more passes, show what's failing and hand the user the
// wheel. Buttons follow the designSuggestion contract — they fill the input,
// never auto-send.

import type { ChatMessage } from '@/store/editor'
import { useT } from '@/lib/i18n/useT'
import { EDITOR_AGENTTEAM_STRINGS } from '@/lib/i18n/dict/editor-agentteam'

export function LoopStopCard({
  loopStop,
  onRetry,
  onDismiss,
}: {
  loopStop: NonNullable<ChatMessage['loopStop']>
  onRetry: (prompt: string) => void
  onDismiss: () => void
}) {
  const t = useT(EDITOR_AGENTTEAM_STRINGS)
  return (
    <div style={{
      marginTop: 7, borderRadius: 8, border: '1px solid rgba(239,68,68,0.3)',
      background: 'rgba(239,68,68,0.05)', padding: '9px 11px',
      display: 'flex', flexDirection: 'column', gap: 7,
    }}>
      <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--app-bad)' }}>
        {t('autoFixStoppedPrefix')} {loopStop.attempts} {loopStop.attempts === 1 ? t('attemptSingular') : t('attemptPlural')} {t('sameErrorSuffix')}
      </div>
      <pre style={{
        margin: 0, padding: '6px 8px', borderRadius: 6, fontSize: 12,
        fontFamily: 'monospace', lineHeight: 1.5, color: 'var(--ide-text2)',
        background: 'color-mix(in srgb, var(--app-bg) 25%, transparent)', whiteSpace: 'pre-wrap', wordBreak: 'break-word',
        maxHeight: 90, overflow: 'auto',
      }}>
        {loopStop.errorSummary}
      </pre>
      <div style={{ display: 'flex', gap: 6 }}>
        <button
          onClick={() => onRetry(loopStop.retryPrompt)}
          title={t('fillsFreshApproachTooltip')}
          style={{ fontSize: 12.5, fontWeight: 700, padding: '4px 10px', borderRadius: 6, border: 'none', background: 'var(--accent)', color: 'var(--app-on-solid)', cursor: 'pointer' }}
        >
          {t('tryDifferentApproach')}
        </button>
        <button
          onClick={onDismiss}
          style={{ fontSize: 12.5, fontWeight: 600, padding: '4px 10px', borderRadius: 6, border: '1px solid var(--ide-border)', background: 'transparent', color: 'var(--ide-text3)', cursor: 'pointer' }}
        >
          {t('stopHere')}
        </button>
      </div>
    </div>
  )
}
