import { WyberLogo } from '@/components/shared/WyberLogo'

export const metadata = {
  title: 'WyberAi — leveling up',
  robots: { index: false, follow: false },
}

export default function MaintenancePage() {
  return (
    <div
      style={{
        minHeight: '100vh',
        background: 'var(--app-bg)',
        color: 'var(--app-text)',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        textAlign: 'center',
        padding: 24,
        fontFamily: 'var(--font-sans)',
      }}
    >
      <div style={{ maxWidth: 480, display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
        <div style={{ marginBottom: 28 }}>
          <WyberLogo markSize={40} wordmarkSize={20} theme="onDark" />
        </div>
        <h1 style={{ fontSize: 28, fontWeight: 600, letterSpacing: '-0.02em', marginBottom: 12 }}>
          We&apos;re leveling up WyberAi
        </h1>
        <p style={{ fontSize: 15, lineHeight: 1.6, color: 'var(--app-text-2)', marginBottom: 8 }}>
          We&apos;re rebuilding core parts of the platform for more reliable builds and better
          pricing. Back shortly — thanks for your patience.
        </p>
        <p style={{ fontSize: 13, color: 'var(--app-text-3)' }}>
          Already-published apps built with WyberAi keep running normally.
        </p>
      </div>
    </div>
  )
}
