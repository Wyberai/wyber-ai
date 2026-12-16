'use client'
import { useEffect, useState } from 'react'
import { OpenHero, type HeroAdapt } from './OpenHero'
import { IntentChooser } from '@/components/shared/IntentChooser'
import { HERO_SEGMENT_STRINGS, type HeroSegment } from '@/lib/hero-segments'
import { DOOR_COOKIE, DOOR_COOKIE_DAYS, PERSONAS } from '@/lib/intent/persona'
import { personaCopy } from '@/lib/intent/persona-i18n'
import { getStoredLang } from '@/lib/intent/client'
import type { Door, Prior } from '@/lib/intent/types'

type Props = { segment?: HeroSegment | null; intentPrior?: Prior | null; initialDoor?: Door | null; initialAsking?: boolean }

/**
 * The hero with the previous homepage's personalisation: copy for the visitor's campaign (security, dev shop, "made with" badge)
 * and, while the India experiment is on, the intent question and the page for the answer. With none of that, it is the plain hero.
 */
export function HomeHero({ segment = null, intentPrior = null, initialDoor = null, initialAsking = false }: Props) {
  const [door, setDoor] = useState<Door | null>(intentPrior ? initialDoor : null)
  const [asking, setAsking] = useState<boolean>(!!intentPrior && !initialDoor && initialAsking)
  const [lang, setLang] = useState<'en' | 'hi' | 'gu'>('en')

  useEffect(() => { const l = getStoredLang(); if (l === 'hi' || l === 'gu') setLang(l) }, [])
  useEffect(() => {
    if (!door) return
    try { document.cookie = `${DOOR_COOKIE}=${door}; path=/; max-age=${60 * 60 * 24 * DOOR_COOKIE_DAYS}; SameSite=Lax` } catch { /* cookies blocked */ }
  }, [door])
  useEffect(() => {
    const rf = document.querySelector('.rf'); if (!rf) return
    if (!door && asking) rf.setAttribute('data-asking', ''); else rf.removeAttribute('data-asking')
    return () => rf.removeAttribute('data-asking')
  }, [door, asking])

  const seg = segment ? HERO_SEGMENT_STRINGS[segment] : null
  const overlay = door ? personaCopy(door, lang) : null
  const c = { ...(seg ?? {}), ...(overlay ?? {}) } as { heroLine1?: string; heroLine2?: string; heroLead?: string; heroPlaceholder?: string }
  const adapt: HeroAdapt | undefined = c.heroLine1 || c.heroLead || door
    ? { line1: c.heroLine1, line2: c.heroLine2, lede: c.heroLead, placeholder: c.heroPlaceholder, seed: door ? PERSONAS[door].demo?.prompt : undefined }
    : undefined

  return (
    <div data-hero-wrap style={{ display: 'contents' }}>
      {intentPrior && (
        <IntentChooser prior={intentPrior} current={door} initialAsking={!!initialAsking && !initialDoor}
          onChoose={(d, clicked) => { setDoor(d); if (clicked) requestAnimationFrame(() => window.scrollTo({ top: 0 })) }} onAsking={setAsking} />
      )}
      <OpenHero adapt={adapt} />
    </div>
  )
}
