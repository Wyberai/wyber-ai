'use client'
import { useEffect } from 'react'

/** Keeps a Signal page's own theme attribute in step with the site theme on <html>, so the shared bar's switch changes the whole page. */
export function SgSync() {
  useEffect(() => {
    const sync = () => {
      const t = document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light'
      document.querySelectorAll('.sg').forEach(el => el.setAttribute('data-sg-theme', t))
    }
    sync()
    const mo = new MutationObserver(sync)
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })
    return () => mo.disconnect()
  }, [])
  return null
}
