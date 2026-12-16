'use client'
import { Suspense } from 'react'
import dynamic from 'next/dynamic'

const GTMCanvas = dynamic(() => import('./GTMCanvas'), { ssr: false, loading: () => (
  <div style={{ height: '100vh', background: 'var(--app-bg)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--app-text-3)', fontFamily: 'system-ui' }}>Loading canvas...</div>
) })

export default function NewCampaignPage() {
  return <Suspense><GTMCanvas /></Suspense>
}
