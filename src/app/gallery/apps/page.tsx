import type { Metadata } from 'next'
import { APPS, fullApp } from '@/lib/app-store/compose'
import Grid from './grid'

export const metadata: Metadata = { title: 'Ready-made apps | WyberAi', description: 'Try a working app in the browser, then use it or build on it.' }

export default function Page() {
  // Full apps first.
  const cards = APPS.map((a) => ({ slug: a.slug, name: a.name, tagline: a.tagline, kind: a.kind, shots: fullApp(a.slug)?.shots.map((s) => s.file) }))
  return <Grid apps={cards.sort((a, b) => Number(!!b.shots) - Number(!!a.shots))} />
}
