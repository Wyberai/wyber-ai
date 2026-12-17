// Shown the moment a project is clicked, while the server gets it ready. Without it a slow first start (up to 10 seconds right after a release,
// seen on 7 Dec) looked like a click that did nothing.
export default function OpeningProject() {
  return (
    <div role="status" aria-live="polite" style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 14, background: 'var(--app-bg)', color: 'var(--app-text-2)', fontFamily: 'var(--font-sans, system-ui, sans-serif)', fontSize: 14 }}>
      <div aria-hidden="true" style={{ width: 28, height: 28, borderRadius: '50%', border: '3px solid rgba(14,165,233,0.25)', borderTopColor: 'var(--app-accent)', animation: 'wy-opening 0.8s linear infinite' }} />
      Opening your project…
      <style>{`@keyframes wy-opening{to{transform:rotate(360deg)}}@media (prefers-reduced-motion:reduce){[aria-hidden]{animation:none!important}}`}</style>
    </div>
  )
}
