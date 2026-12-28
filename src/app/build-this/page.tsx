import type { Metadata } from 'next'
import Link from 'next/link'
import { ideaFromLink } from '@/lib/build-link'
import { IdeaForm } from './IdeaForm'

export const metadata: Metadata = { title: 'Build this app', robots: { index: false } }

export default async function BuildThisPage({ searchParams }: { searchParams: Promise<{ idea?: string | string[] }> }) {
  const idea = ideaFromLink((await searchParams).idea)
  return (
    <main style={{ maxWidth: 620, margin: '0 auto', padding: '56px 20px', color: 'var(--app-text)', fontFamily: 'var(--font-sans)' }}>
      <h1 style={{ fontSize: 28, fontWeight: 800, marginBottom: 8 }}>Build this app</h1>
      <p style={{ color: 'var(--app-text-2)', marginBottom: 18, lineHeight: 1.6 }}>
        Someone sent you these words. Read them, change anything you like, then build. Nothing is built until you press the button, and a build uses credits from your account.
      </p>
      <IdeaForm idea={idea} />
      <p style={{ marginTop: 18, fontSize: 13 }}><Link href="/" style={{ color: 'var(--app-accent)' }}>About WyberAi</Link></p>
    </main>
  )
}
