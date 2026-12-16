'use client'
import { useEffect } from 'react'
import { useRouter } from 'next/navigation'

export default function ComingSoonPage() {
  const router = useRouter()
  useEffect(() => { router.replace('/') }, [router])
  return (
    <div style={{ minHeight: '100vh', background: 'var(--app-bg)', color: 'var(--app-text)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: 'var(--font-sans)' }}>
      <p style={{ fontSize: 14, color: 'var(--app-text-3)' }}>Redirecting...</p>
    </div>
  )
}
