// Extra ways into a customer's app: a code by text message, a company sign-on, and a check that stops robots. Each is made by adding
// to the fixed sign-in code, so an app that asks for none of them gets exactly the same files as before. Web apps on Supabase only.
// The texts are sent, and the robot check is verified, by the owner's own database with the owner's own accounts.

export type Extras = { phone?: boolean; sso?: boolean; captchaKey?: string }

const SITE_KEY = /^[A-Za-z0-9_-]{10,100}$/

export const cleanExtras = (e: Extras | undefined): Extras => ({
  ...(e?.phone ? { phone: true } : {}),
  ...(e?.sso ? { sso: true } : {}),
  ...(e?.captchaKey && SITE_KEY.test(e.captchaKey) ? { captchaKey: e.captchaKey } : {}),
})

export const hasExtras = (e: Extras) => !!(e.phone || e.sso || e.captchaKey)

/** What the app already has, so updating it takes nothing away. */
export const extrasIn = (config: string): Extras => {
  try { return cleanExtras(JSON.parse(/export const EXTRAS = (\{[^\n]*\})/.exec(config)?.[1] ?? '{}')) } catch { return {} }
}

const swap = (source: string, from: string, to: string) => {
  if (!source.includes(from)) throw new Error('The sign-in code has changed: ' + from.slice(0, 60))
  return source.replace(from, () => to)
}

const CORE_METHODS = String.raw`    setCaptcha(value: string) { captcha = value },
    async sendText(phone: string): Promise<SignResult> {
      try {
        const res = await call('/auth/v1/otp', { method: 'POST', body: { phone: phone.replace(/[^+0-9]/g, '') } })
        return res.ok ? { ok: true } : { ok: false, message: reason(res.data) }
      } catch { return { ok: false, message: 'Could not reach the server. Check your connection.' } }
    },
    async useText(phone: string, code: string): Promise<SignResult> {
      try {
        const res = await call('/auth/v1/verify', { method: 'POST', body: { type: 'sms', phone: phone.replace(/[^+0-9]/g, ''), token: code.trim() } })
        if (!res.ok || !res.data || !res.data.access_token) return { ok: false, message: reason(res.data) }
        await enter(res.data)
        return { ok: true }
      } catch { return { ok: false, message: 'Could not reach the server. Check your connection.' } }
    },
    /** Where a company's own sign-in page is, for the part after @ in a work email. */
    async companyUrl(domain: string, returnTo: string): Promise<{ url: string; message: string }> {
      try {
        const verifier = base64url(crypto.getRandomValues(new Uint8Array(48)))
        await device.set(VERIFIER, Date.now() + ':' + verifier)
        const challenge = base64url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))))
        const res = await call('/auth/v1/sso', { method: 'POST', body: { domain: domain.trim().toLowerCase(), redirect_to: returnTo, code_challenge: challenge, code_challenge_method: 's256', skip_http_redirect: true } })
        return res.ok && res.data && res.data.url ? { url: res.data.url, message: '' } : { url: '', message: reason(res.data) }
      } catch { return { url: '', message: 'Could not reach the server. Check your connection.' } }
    },
`

export function extraCore(core: string): string {
  let out = swap(core, "  const call = async (path: string, init:", "  let captcha = ''\n  const call = async (path: string, init:")
  // A robot-check answer is good once: it goes with the next sign-in request and the box is asked for a new one.
  out = swap(out, "body: init.body === undefined ? undefined : JSON.stringify(init.body) })", "body: init.body === undefined ? undefined : JSON.stringify(captcha && /\\/auth\\/v1\\/(signup|otp|sso|token\\?grant_type=password)/.test(path) ? { ...(init.body as object), gotrue_meta_security: { captcha_token: captcha } } : init.body) })\n    if (captcha && /\\/auth\\/v1\\/(signup|otp|sso|token\\?grant_type=password)/.test(path)) { captcha = ''; window.dispatchEvent(new Event('wl-captcha-used')) }")
  out = swap(out, "email: data.user.email || '' },", "email: data.user.email || data.user.phone || '' },")
  return swap(out, "    async signUp(email: string, password: string): Promise<SignResult> {", CORE_METHODS + "    async signUp(email: string, password: string): Promise<SignResult> {")
}

const SCREENS = String.raw`function Robot() {
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!EXTRAS.captchaKey) return
    const w = window as any
    let id: any
    let timer: any
    const draw = () => {
      if (!w.turnstile || !box.current) { timer = setTimeout(draw, 200); return }
      id = w.turnstile.render(box.current, { sitekey: EXTRAS.captchaKey, callback: (t: string) => cloud.setCaptcha(t), 'expired-callback': () => cloud.setCaptcha('') })
    }
    if (!document.querySelector('script[data-wl-robot]')) {
      const s = document.createElement('script')
      s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js'
      s.async = true
      s.dataset.wlRobot = '1'
      document.head.appendChild(s)
    }
    draw()
    const again = () => { if (id !== undefined) w.turnstile.reset(id) }
    window.addEventListener('wl-captcha-used', again)
    return () => { clearTimeout(timer); window.removeEventListener('wl-captcha-used', again); if (id !== undefined) w.turnstile.remove(id) }
  }, [])
  return EXTRAS.captchaKey ? <div ref={box} /> : null
}

function OtherWay({ kind, back }: { kind: 'text' | 'company'; back: () => void }) {
  const [value, setValue] = useState('')
  const [code, setCode] = useState('')
  const [sent, setSent] = useState(false)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true); setMessage('')
    if (kind === 'company') {
      const res = await cloud.companyUrl(value.split('@').pop() || '', window.location.origin + window.location.pathname)
      if (res.url) window.location.assign(res.url)
      else setMessage(res.message)
    } else {
      const res = sent ? await cloud.useText(value, code) : await cloud.sendText(value)
      if (!res.ok) setMessage(res.message)
      else if (!sent) setSent(true)
    }
    setBusy(false)
  }
  return (
    <form className="wl-card" onSubmit={submit}>
      <h1>{kind === 'text' ? 'Sign in with your phone' : 'Company sign-in'}</h1>
      <p className="wl-quiet">{APP_NAME}</p>
      {kind === 'company'
        ? <label>Work email<input type="email" required autoComplete="email" value={value} onChange={e => setValue(e.target.value)} /></label>
        : sent
          ? <label>Code from the text message<input key="code" inputMode="numeric" autoComplete="one-time-code" required autoFocus value={code} onChange={e => setCode(e.target.value)} /></label>
          : <label>Phone number, with country code<input key="phone" type="tel" required autoComplete="tel" placeholder="+91 98765 43210" value={value} onChange={e => setValue(e.target.value)} /></label>}
      {message ? <p role="alert" className="wl-bad">{message}</p> : null}
      <Robot />
      <button type="submit" className="wl-primary" disabled={busy}>{busy ? 'One moment…' : kind === 'company' ? 'Continue' : sent ? 'Sign in' : 'Text me a code'}</button>
      <button type="button" className="wl-link" onClick={back}>Use email and password</button>
    </form>
  )
}

function SignInForm() {
  const [way, setWay] = useState<'email' | 'text' | 'company'>('email')
  if (way !== 'email') return <OtherWay kind={way} back={() => setWay('email')} />
  return (
    <>
      <EmailForm />
      {EXTRAS.phone ? <button type="button" className="wl-link" onClick={() => setWay('text')}>Use your phone number instead</button> : null}
      {EXTRAS.sso ? <button type="button" className="wl-link" onClick={() => setWay('company')}>Sign in through your company</button> : null}
    </>
  )
}

`

export function extraGate(gate: string): string {
  let out = swap(gate, "useEffect, useState, type FormEvent", "useEffect, useRef, useState, type FormEvent")
  out = swap(out, "SUPABASE_KEY, PROVIDERS } from './config'", "SUPABASE_KEY, PROVIDERS, EXTRAS } from './config'")
  out = swap(out, 'function SignInForm() {', 'function EmailForm() {')
  out = swap(out, '      <button type="submit" className="wl-primary" disabled={busy}>', '      <Robot />\n      <button type="submit" className="wl-primary" disabled={busy}>')
  return swap(out, 'function Account() {', SCREENS + 'function Account() {')
}
