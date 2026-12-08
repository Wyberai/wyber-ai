import { NavbarClient as Navbar } from '@/components/shared/NavbarClient'
import { Footer } from '@/components/shared/FooterClient'
import Link from 'next/link'
import type { Metadata } from 'next'

const URL = 'https://wyberai.com/press/prompt-to-business'
const TITLE = 'WyberAi starts the Day 100 project: from prompt to code to prompt to business'
const SUMMARY = 'WyberAi is working past the flashy front end: describe your business in plain words and build the parts behind the screen, such as records, monthly bills and sign-in.'
const PUBLISHED = '2026-12-09'

export const metadata: Metadata = {
  title: { absolute: 'WyberAi: the Day 100 project, from prompt to business' },
  description: SUMMARY,
  alternates: { canonical: URL },
  openGraph: { type: 'article', url: URL, title: TITLE, description: SUMMARY, publishedTime: PUBLISHED },
  twitter: { card: 'summary_large_image', title: TITLE, description: SUMMARY },
}

const jsonLd = {
  '@context': 'https://schema.org', '@type': 'NewsArticle', headline: 'WyberAi starts the Day 100 project: prompt to business', description: SUMMARY,
  datePublished: PUBLISHED, dateModified: PUBLISHED, mainEntityOfPage: URL,
  author: { '@type': 'Organization', name: 'WyberAi', url: 'https://wyberai.com' },
  publisher: { '@type': 'Organization', name: 'SignalPulse Technologies LLC', url: 'https://wyberai.com' },
}

const h2 = { fontFamily: 'var(--font-display)', fontSize: 24, fontWeight: 700, letterSpacing: '-0.02em', color: 'var(--text)', margin: '36px 0 12px' } as const
const p = { fontSize: 16.5, color: 'var(--text2)', lineHeight: 1.75, margin: '0 0 16px' } as const
const list = { ...p, paddingLeft: 22 } as const

export default function Page() {
  return (
    <div style={{ minHeight: '100vh', background: 'var(--bg)', fontFamily: 'var(--font-sans)' }}>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      <Navbar />
      <article style={{ maxWidth: 720, margin: '0 auto', padding: 'clamp(64px,10vw,100px) clamp(16px,4vw,40px) 56px' }}>
        <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--sky)', letterSpacing: '0.12em', textTransform: 'uppercase', marginBottom: 14 }}>Press release · December 9, 2026</div>
        <h1 style={{ fontFamily: 'var(--font-display)', fontSize: 'clamp(30px,4.5vw,44px)', fontWeight: 700, letterSpacing: '-0.025em', color: 'var(--text)', margin: '0 0 24px', lineHeight: 1.15 }}>{TITLE}</h1>

        <p style={p}>Products made by prompting are often described as a good-looking front end with little behind it. The complaint is fair more often than it should be: the demo looks finished, and then somebody needs to sign in, a customer asks what they owe, and last week’s records have to still be there.</p>
        <p style={p}>WyberAi is calling its answer the Day 100 project. The aim is that an app made today should work like one that has been in use for a hundred days, and that building the part behind the screen should be far easier and faster than wiring it up by hand.</p>

        <h2 style={h2}>What you can do now</h2>
        <ul style={list}>
          <li>Describe your business in your own words and get a working website or app, with no coding needed to start.</li>
          <li>Keep customers and daily records, and have monthly bills worked out from them, for services such as tiffin, milk or water jar delivery.</li>
          <li>Connect your own Supabase account to add sign-in and keep data online, with a list of what is still left to set up and a link to each setting.</li>
          <li>Publish to a link you can share, try changes on a private test link first, and go back to an earlier version.</li>
        </ul>

        <h2 style={h2}>What is still early</h2>
        <p style={p}>Taking payments with your own Razorpay, Stripe or Dodo account, subscriptions and invoices are available to set up, and are the newest parts of the project. Day 100 is a high bar and we are not there yet. If you try it and something breaks, we would rather hear it than pretend it does not: <a href="mailto:hello@wyberai.com" style={{ color: 'var(--sky)' }}>hello@wyberai.com</a>.</p>

        <h2 style={h2}>About WyberAi</h2>
        <p style={p}>WyberAi is an AI app builder for web apps, websites, SaaS products and mobile apps, with security checks before an app goes live. It is a product of SignalPulse Technologies LLC.</p>

        <p style={{ ...p, marginTop: 28 }}>
          <Link href="/signup" style={{ color: 'var(--sky)', fontWeight: 700 }}>Start building free</Link>
          {' · '}
          <Link href="/press" style={{ color: 'var(--sky)' }}>All press releases</Link>
        </p>
      </article>
      <Footer />
    </div>
  )
}
