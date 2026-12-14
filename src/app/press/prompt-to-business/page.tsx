import { NavbarClient as Navbar } from '@/components/shared/NavbarClient'
import { Footer } from '@/components/shared/FooterClient'
import Link from 'next/link'
import type { Metadata } from 'next'

const URL = 'https://wyberai.com/press/prompt-to-business'
const TITLE = 'WyberAi moves from prompt to code to prompt to business'
const SUMMARY = 'Say what your business does and WyberAi builds the whole thing: the screens and everything behind them, from sign-in and customer records to bills and payments.'
const PUBLISHED = '2026-12-09'
// A page that sets its own openGraph replaces the site's default card, so it must bring its own picture or shares show a bare link.
const SHARE_IMAGE = 'https://wyberai.com/api/og?title=Prompt%20to%20business&sub=Describe%20your%20business.%20Get%20one%20that%20works%20like%20day%20100.'

export const metadata: Metadata = {
  title: { absolute: 'WyberAi moves from prompt to code to prompt to business' },
  description: SUMMARY,
  alternates: { canonical: URL },
  openGraph: { type: 'article', url: URL, title: TITLE, description: SUMMARY, publishedTime: PUBLISHED, images: [{ url: SHARE_IMAGE, width: 1200, height: 630, alt: 'WyberAi: prompt to business' }] },
  twitter: { card: 'summary_large_image', title: TITLE, description: SUMMARY, images: [SHARE_IMAGE] },
}

const jsonLd = {
  '@context': 'https://schema.org', '@type': 'NewsArticle', headline: TITLE, description: SUMMARY,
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

        <p style={{ ...p, fontSize: 19, color: 'var(--text)' }}>Most AI builders hand you screens. WyberAi is building you the business behind them: say what you do in your own words, and get an app that signs people in, keeps your records, works out who owes what and takes the money.</p>
        <p style={p}>We call it the Day 100 project. An app you create today should work like one you have been running for a hundred days. No coding needed to start.</p>

        <h2 style={h2}>Say it, and it is built</h2>
        <ul style={list}>
          <li>Websites, web apps, SaaS products and mobile apps, from a description in plain words.</li>
          <li>It remembers your business: your rules and skills carry across everything you build.</li>
          <li>Designs and ready components you can drop in, with words written for your business.</li>
        </ul>

        <h2 style={h2}>Run your day on it</h2>
        <ul style={list}>
          <li>Customers, daily records and monthly bills worked out for you, for tiffin, milk, water jars and services like them.</li>
          <li>Sign-up and sign-in with your data in your own database, and a guide that tells you exactly what to switch on.</li>
          <li>Team roles, a customer list and a client portal, added from Developer mode.</li>
          <li>Connect Google Sheets, Gmail, HubSpot or Slack so form entries land where you already work.</li>
        </ul>

        <h2 style={h2}>Get paid</h2>
        <ul style={list}>
          <li>Take payments with your own Razorpay, Stripe or Dodo account, so the money goes to you.</li>
          <li>Subscriptions, numbered invoices and receipts.</li>
        </ul>

        <h2 style={h2}>Go live and stay in control</h2>
        <ul style={list}>
          <li>Publish in one press, try changes on a private test link, and go back to an earlier version.</li>
          <li>Security checks before your app goes live, and saved keys are stored encrypted.</li>
          <li>Visitor counts without cookies, and an email when a visitor hits an error.</li>
          <li>Building for clients? Take their brief, share a preview, send a quote and collect their approval.</li>
        </ul>

        <p style={p}>For the people who do write code: <Link href="/blog/developer-mode-explained" style={{ color: 'var(--sky)' }}>Developer mode</Link> shows the code, lets you review and undo what the AI changed, adds a terminal and data snapshots, and connects GitHub and your own Vercel. The <Link href="/docs/developers" style={{ color: 'var(--sky)' }}>developer docs</Link> list what it does not do yet.</p>

        <h2 style={h2}>About WyberAi</h2>
        <p style={p}>WyberAi turns plain words into websites, web apps, SaaS products and mobile apps, with security checks before they go live. It is a product of SignalPulse Technologies LLC. Questions and feedback: <a href="mailto:hello@wyberai.com" style={{ color: 'var(--sky)' }}>hello@wyberai.com</a>.</p>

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
