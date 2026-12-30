import type { Metadata } from 'next'
import { Navbar } from '@/components/shared/Navbar'
import { Footer } from '@/components/shared/Footer'
import EnquireForm from './EnquireForm'

export const metadata: Metadata = {
  title: 'Custom software enquiry — WyberAi',
  description: 'Tell us what you want built: web and mobile software, customer portals and internal tools.',
  alternates: { canonical: '/enquire' },
}

export default function EnquirePage() {
  return (
    <div style={{ minHeight: '100vh', background: 'var(--app-bg)', color: 'var(--app-text)', fontFamily: 'var(--font-sans)', display: 'flex', flexDirection: 'column' }}>
      <Navbar />
      <main style={{ flex: 1, width: '100%', maxWidth: 620, margin: '0 auto', padding: 'clamp(40px,7vw,80px) 16px' }}>
        <h1 style={{ fontFamily: 'var(--font-display)', fontSize: 'clamp(28px,4vw,44px)', fontWeight: 800, letterSpacing: '-0.04em', lineHeight: 1.1, margin: '0 0 14px' }}>
          Tell us what you want built
        </h1>
        <p style={{ fontSize: 16, color: 'var(--app-text-2)', lineHeight: 1.65, margin: '0 0 32px' }}>
          We build custom web and mobile software for businesses: order handling, stock, invoicing, customer portals and internal tools that replace spreadsheets.
        </p>
        <EnquireForm />
      </main>
      <Footer />
    </div>
  )
}
