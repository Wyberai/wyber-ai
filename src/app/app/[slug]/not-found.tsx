// Shown, with a 404 status, when no page is published at a /app/<slug> address (never published, or unpublished).
export default function PublishedAppNotFound() {
  return (
    <main style={{ minHeight: '100vh', background: 'var(--app-bg)', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', textAlign: 'center', padding: 24, fontFamily: 'var(--font-sans)', gap: 10 }}>
      <h1 style={{ color: 'var(--app-text)', fontSize: 20, fontWeight: 700, margin: 0 }}>This page isn’t available</h1>
      <p style={{ color: 'var(--app-text-2)', fontSize: 14, lineHeight: 1.6, margin: 0, maxWidth: 360 }}>There is no published page at this address. It may have been unpublished, or the address may be wrong.</p>
    </main>
  )
}
