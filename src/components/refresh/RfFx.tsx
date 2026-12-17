'use client'
import { useEffect } from 'react'
import { isSkin } from '@/ui/skin'

/** Small behaviours CSS cannot do: the ?skin= preview, the bento tiles' light follows the pointer, and a saved dark choice is applied. */
export function RfFx() {
  useEffect(() => {
    const root = document.querySelector('.rf') as HTMLElement | null; if (!root) return
    // ?skin=name previews any registered skin on this page (nothing is stored)
    const wanted = new URLSearchParams(location.search).get('skin')
    if (isSkin(wanted)) document.querySelectorAll('.rf').forEach(el => el.setAttribute('data-skin', wanted))
    try { const t = localStorage.getItem('wyber-sg-theme'); if (t === 'dark' || t === 'light') root.setAttribute('data-theme', t) } catch {}
    const onMove = (e: PointerEvent) => {
      const tile = (e.target as HTMLElement).closest<HTMLElement>('.rf-tile'); if (!tile) return
      const r = tile.getBoundingClientRect()
      tile.style.setProperty('--mx', `${e.clientX - r.left}px`); tile.style.setProperty('--my', `${e.clientY - r.top}px`)
    }
    root.addEventListener('pointermove', onMove, { passive: true })
    return () => root.removeEventListener('pointermove', onMove)
  }, [])
  return null
}
