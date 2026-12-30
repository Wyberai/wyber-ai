'use client'
import Link from 'next/link'
import { useState } from 'react'
import { COUNTRIES } from '@/lib/desk/enquiry'
import { BUDGETS, TIMELINES } from '@/lib/desk/rules'

const empty = { name: '', email: '', phone: '', company: '', country: '', need: '', budget: '', timeline: '', website: '' }
const field: React.CSSProperties = { width: '100%', boxSizing: 'border-box', marginTop: 6, padding: '12px 14px', borderRadius: 10, border: '1px solid var(--app-line)', background: 'var(--app-surface)', color: 'var(--app-text)', font: 'inherit', fontSize: 16 }
const label: React.CSSProperties = { display: 'block', fontSize: 13, fontWeight: 600 }

export default function EnquireForm() {
  const [form, setForm] = useState(empty)
  const [state, setState] = useState<'' | 'sending' | 'sent'>('')
  const [error, setError] = useState('')
  const set = (k: keyof typeof empty) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => setForm(f => ({ ...f, [k]: e.target.value }))

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setState('sending'); setError('')
    try {
      const res = await fetch('/api/enquiry', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(form) })
      const data = await res.json().catch(() => ({})) as { error?: string }
      if (!res.ok) { setState(''); return setError(data.error ?? 'Something went wrong. Please try again.') }
      setState('sent')
    } catch {
      setState(''); setError('No connection. Please try again.')
    }
  }

  if (state === 'sent') return <p role="status" style={{ padding: 20, borderRadius: 14, background: 'var(--app-accent-soft)', lineHeight: 1.6 }}>Thank you, we have your enquiry. A person will get back to you at {form.email}.</p>

  const input = (k: keyof typeof empty, text: string, props: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <label style={label}>{text}<input style={field} value={form[k]} onChange={set(k)} {...props} /></label>
  )
  const select = (k: keyof typeof empty, text: string, options: readonly string[]) => (
    <label style={label}>{text}
      <select style={field} value={form[k]} onChange={set(k)}><option value="">Choose</option>{options.map(o => <option key={o}>{o}</option>)}</select>
    </label>
  )

  return (
    <form onSubmit={submit} style={{ display: 'grid', gap: 18 }}>
      {input('name', 'Your name', { required: true, autoComplete: 'name', maxLength: 80 })}
      {input('email', 'Work email', { required: true, type: 'email', autoComplete: 'email', maxLength: 120 })}
      {input('phone', 'Phone or WhatsApp, with country code (optional)', { type: 'tel', autoComplete: 'tel', maxLength: 30 })}
      {input('company', 'Company (optional)', { autoComplete: 'organization', maxLength: 120 })}
      <label style={label}>What do you want built?
        <textarea style={{ ...field, resize: 'vertical' }} rows={5} required minLength={10} maxLength={800} value={form.need} onChange={set('need')} />
      </label>
      {select('country', 'Country', COUNTRIES)}
      {select('budget', 'Budget (optional)', BUDGETS)}
      {select('timeline', 'When do you want it? (optional)', TIMELINES)}
      {/* Hidden from people, filled by bots. */}
      <input type="text" name="website" value={form.website} onChange={set('website')} tabIndex={-1} autoComplete="off" aria-hidden="true" style={{ position: 'absolute', left: -9999, width: 1, height: 1 }} />
      {error && <p role="alert" style={{ margin: 0, color: 'var(--app-bad)' }}>{error}</p>}
      <button type="submit" disabled={state === 'sending'} style={{ padding: '14px 24px', borderRadius: 10, border: 'none', background: 'var(--app-accent)', color: 'var(--app-on-solid)', font: 'inherit', fontSize: 15, fontWeight: 700, cursor: 'pointer' }}>
        {state === 'sending' ? 'Sending…' : 'Send enquiry'}
      </button>
      <p style={{ margin: 0, fontSize: 12.5, color: 'var(--app-text-3)' }}>By sending this you agree that we may email, call or WhatsApp you about your enquiry. See our <Link href="/privacy" style={{ color: 'inherit' }}>privacy policy</Link>.</p>
    </form>
  )
}
