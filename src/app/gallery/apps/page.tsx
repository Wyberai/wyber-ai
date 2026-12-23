import type { Metadata } from 'next'
import { APPS } from '@/lib/app-store/compose'
import Grid from './grid'

export const metadata: Metadata = { title: 'Ready-made apps | WyberAi', description: 'Try a working app in the browser, then use it or build on it.' }

export default function Page() {
  return <Grid apps={APPS.map((a) => ({ slug: a.slug, name: a.name, tagline: a.tagline, kind: a.kind }))} />
}
