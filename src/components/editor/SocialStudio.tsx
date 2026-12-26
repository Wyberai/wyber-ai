'use client'
// Social Studio: the business on one card, three posts to choose from, and a board the owner approves from.
// Shown only where it is switched on. Nothing is posted from here: the owner opens the network and presses Post.
import { useCallback, useEffect, useState, type CSSProperties } from 'react'
import { NETWORKS, lengthOf, openLink, problemsWith, type NetworkId } from '@/lib/social/networks'
import { upcoming } from '@/lib/social/festivals'
import { LANGUAGES, cleanProfile, type Card, type CardStatus, type Profile, type Studio } from '@/lib/social/studio'

const box: CSSProperties = { border: '1px solid var(--ide-border)', borderRadius: 10, padding: 10, marginBottom: 10 }
const small: CSSProperties = { padding: '6px 10px', borderRadius: 7, border: '1px solid var(--ide-border)', background: 'none', color: 'var(--ide-text)', fontSize: 12, fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit' }
const main: CSSProperties = { ...small, background: 'var(--app-accent)', borderColor: 'var(--app-accent)', color: 'var(--app-on-solid)' }
const field: CSSProperties = { width: '100%', padding: '7px 8px', borderRadius: 8, border: '1px solid var(--ide-border)', background: 'var(--ide-bg, #0d0d14)', color: 'var(--ide-text)', fontSize: 13, fontFamily: 'inherit', boxSizing: 'border-box' }
const note: CSSProperties = { fontSize: 12, color: 'var(--ide-text3)', lineHeight: 1.5 }
const row: CSSProperties = { display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 8 }

const TABS: { id: CardStatus; label: string }[] = [{ id: 'suggested', label: 'Suggested' }, { id: 'approved', label: 'Approved' }, { id: 'posted', label: 'Posted' }]
const TEXTS: { key: 'sells' | 'different' | 'buyers' | 'city' | 'tone'; label: string }[] = [
  { key: 'sells', label: 'What you sell' }, { key: 'different', label: 'What makes you different' }, { key: 'buyers', label: 'Who buys' }, { key: 'city', label: 'City or area' }, { key: 'tone', label: 'How it should sound' },
]

type View = Studio & { prices?: { picture: number; video: number | null } }

export function SocialStudio({ projectId, link }: { projectId: string; link: string }) {
  const [studio, setStudio] = useState<View | null>(null)
  const [form, setForm] = useState<Profile | null>(null)
  const [tab, setTab] = useState<CardStatus>('suggested')
  const [about, setAbout] = useState('')
  const [busy, setBusy] = useState('')
  const [problem, setProblem] = useState('')
  const [copied, setCopied] = useState('')

  const call = useCallback(async (body: Record<string, unknown>, where = 'studio') => {
    try {
      const res = await fetch(`/api/social/${where}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ projectId, ...body }) })
      const data = await res.json().catch(() => ({}))
      // Loading again must not wipe the reason something just failed.
      if (res.ok) { if (body.action !== 'load') setProblem(''); return data as Record<string, unknown> }
      setProblem(String(data.error || 'Could not do that just now.'))
    } catch { setProblem('Could not reach us. Check your connection.') }
    return null
  }, [projectId])

  useEffect(() => {
    let gone = false
    const load = async () => { const d = await call({ action: 'load' }); if (!gone && d) setStudio(d as unknown as View) }
    void load()
    return () => { gone = true }
  }, [call])

  // While a video is being made, look in on it every ten seconds.
  const making = studio?.cards.filter(c => c.making).map(c => c.id).join(',') ?? ''
  useEffect(() => {
    if (!making) return
    let looking = false
    const timer = setInterval(async () => {
      if (looking) return
      looking = true
      for (const cardId of making.split(',')) {
        const d = await call({ action: 'check', cardId }, 'media')
        // A failed video says why and gives the credits back; load again so the card stops waiting.
        const next = d ?? await call({ action: 'load' })
        if (next) setStudio(s => (s ? { ...(next as unknown as View), profile: s.profile } : s))
        if (!d) break
      }
      looking = false
    }, 10_000)
    return () => clearInterval(timer)
  }, [making, call])

  const media = async (action: 'picture' | 'video' | 'remove', cardId: string) => {
    if (action === 'video' && !window.confirm(`Make a 5 second video for ${studio?.prices?.video} credits?`)) return
    setBusy(`${action}:${cardId}`)
    const d = await call({ action, cardId }, 'media')
    setBusy('')
    if (d) setStudio(d as unknown as View)
  }

  const draftProfile = async () => {
    setBusy('profile')
    const d = await call({ action: 'profile' })
    setBusy('')
    setForm(cleanProfile(d?.profile ?? studio?.profile ?? {}))
  }
  const saveProfile = async () => {
    setBusy('save')
    const d = await call({ action: 'save', profile: form })
    setBusy('')
    if (d) { setStudio(d as unknown as View); setForm(null) }
  }
  const suggest = async () => {
    setBusy('suggest')
    const d = await call({ action: 'suggest', about })
    setBusy('')
    if (d) { setStudio(d as unknown as View); setTab('suggested') }
  }
  /** Shown at once, then saved. */
  const keep = (cards: Card[]) => {
    setStudio(s => (s ? { ...s, cards } : s))
    void call({ action: 'save', cards })
  }
  const change = (id: string, patch: Partial<Card>) => keep(studio!.cards.map(c => (c.id === id ? { ...c, ...patch } : c)))
  const type = (id: string, patch: Partial<Card>) => setStudio(s => (s ? { ...s, cards: s.cards.map(c => (c.id === id ? { ...c, ...patch } : c)) } : s))

  const words = (c: Card) => (c.title ? `${c.title}\n\n${c.text}` : c.text)
  const copy = async (c: Card) => {
    try { await navigator.clipboard.writeText(words(c)); setCopied(c.id); setTimeout(() => setCopied(''), 1800) } catch { setProblem('Your browser blocked copying. Select the text and copy it.') }
  }
  const open = (c: Card) => {
    const href = openLink(c.network, c, link)
    if (!href) return
    if (c.network === 'facebook') void copy(c)
    window.open(href, '_blank', 'noopener,noreferrer')
  }
  const share = (c: Card) => { void navigator.share({ text: words(c) }).catch(() => {}) }

  if (!studio) return <div style={{ ...box, ...note }}>{problem || 'Opening Social Studio…'}</div>
  const profile = studio.profile
  const coming = upcoming(profile?.country ?? 'other', new Date().toISOString().slice(0, 10), 45).slice(0, 3)
  const shown = studio.cards.filter(c => c.status === tab)

  return (
    <div style={{ marginBottom: 16 }}>
      <div style={{ fontWeight: 700, marginBottom: 6 }}>Social Studio</div>

      {form ? (
        <div style={box}>
          <div style={{ ...note, marginBottom: 6 }}>Check this and correct it. Posts are written from it.</div>
          {TEXTS.map(t => (
            <label key={t.key} style={{ display: 'block', marginBottom: 6 }}>
              <span style={note}>{t.label}</span>
              <input value={form[t.key]} onChange={e => setForm({ ...form, [t.key]: e.target.value })} style={field} />
            </label>
          ))}
          <div style={{ display: 'flex', gap: 8 }}>
            <label style={{ flex: 1 }}><span style={note}>Country (for festival dates)</span>
              <select value={form.country} onChange={e => setForm({ ...form, country: e.target.value as Profile['country'] })} style={field}>
                <option value="IN">India</option><option value="AE">United Arab Emirates</option><option value="other">Somewhere else</option>
              </select>
            </label>
            <label style={{ flex: 1 }}><span style={note}>Language of posts</span>
              <select value={form.language} onChange={e => setForm({ ...form, language: e.target.value })} style={field}>
                {LANGUAGES.map(l => <option key={l}>{l}</option>)}
              </select>
            </label>
          </div>
          <div style={row}>
            <button type="button" style={main} disabled={busy === 'save'} onClick={saveProfile}>{busy === 'save' ? 'Saving…' : 'Save'}</button>
            <button type="button" style={small} onClick={() => setForm(null)}>Cancel</button>
          </div>
        </div>
      ) : !profile ? (
        <div style={box}>
          <div style={{ ...note, marginBottom: 8 }}>First, a short profile of your business. We fill it in from your app and you correct it.</div>
          <button type="button" style={main} disabled={busy === 'profile'} onClick={draftProfile}>{busy === 'profile' ? 'Reading your app…' : 'Set up my profile'}</button>
        </div>
      ) : (
        <>
          <div style={{ ...box, display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'center' }}>
            <span style={note}>{profile.sells || 'No description yet'}{profile.city ? ` · ${profile.city}` : ''} · {profile.language}</span>
            <button type="button" style={small} onClick={() => setForm(profile)}>Edit</button>
          </div>
          <div style={box}>
            {coming.length > 0 && <div style={{ ...note, marginBottom: 8 }}>Coming up: {coming.map(f => `${f.name} ${f.inDays === 0 ? 'today' : `in ${f.inDays} days`}${f.about ? ' (expected)' : ''}`).join(', ')}</div>}
            <input value={about} onChange={e => setAbout(e.target.value)} maxLength={300} placeholder="Anything to include? For example: we now deliver on Sundays" aria-label="What the posts should include" style={field} />
            <div style={row}>
              <button type="button" style={main} disabled={busy === 'suggest'} onClick={suggest}>{busy === 'suggest' ? 'Thinking…' : 'Suggest my next posts'}</button>
            </div>
          </div>

          <div role="tablist" style={{ ...row, marginTop: 0, marginBottom: 8 }}>
            {TABS.map(t => (
              <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} style={{ ...small, borderColor: tab === t.id ? 'var(--app-accent)' : 'var(--ide-border)' }} onClick={() => setTab(t.id)}>
                {t.label} {studio.cards.filter(c => c.status === t.id).length}
              </button>
            ))}
          </div>
          {!shown.length && <div style={{ ...note, marginBottom: 10 }}>{tab === 'suggested' ? 'Nothing waiting. Ask for suggestions.' : tab === 'approved' ? 'Approve a suggestion and it waits here to be posted.' : 'Posts you mark as posted are listed here.'}</div>}
          {shown.map(c => {
            const n = NETWORKS.find(x => x.id === c.network)!
            const problems = c.status === 'posted' ? [] : problemsWith(c.network, c).filter(p => !/picture or video/.test(p))
            return (
              <div key={c.id} style={box}>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, marginBottom: 4 }}>
                  <select value={c.network} aria-label="Network" disabled={c.status === 'posted'} onChange={e => change(c.id, { network: e.target.value as NetworkId })} style={{ ...small, background: 'var(--ide-bg, #0d0d14)' }}>
                    {NETWORKS.map(x => <option key={x.id} value={x.id}>{x.label}</option>)}
                  </select>
                  <span style={note}>{lengthOf(c.network, c.text)} / {n.maxChars}</span>
                </div>
                {c.reason && c.status !== 'posted' && <div style={{ ...note, marginBottom: 6 }}>{c.reason}</div>}
                {n.titleMax && <input value={c.title ?? ''} placeholder="Title" aria-label="Title" onChange={e => type(c.id, { title: e.target.value })} onBlur={() => keep(studio.cards)} style={{ ...field, marginBottom: 6 }} />}
                <textarea value={c.text} readOnly={c.status === 'posted'} aria-label="Post text" rows={Math.min(10, Math.max(3, Math.ceil(c.text.length / 46)))} onChange={e => type(c.id, { text: e.target.value })} onBlur={() => keep(studio.cards)} style={{ ...field, resize: 'vertical' }} />
                {problems.map(p => <div key={p} style={{ ...note, color: 'var(--app-warn)' }}>{p}</div>)}
                {c.media && (
                  <div style={{ marginTop: 8 }}>
                    {/\.mp4(\?|$)/i.test(c.media)
                      ? <video src={c.media} controls muted playsInline style={{ width: '100%', maxHeight: 260, borderRadius: 8 }} />
                      : /* eslint-disable-next-line @next/next/no-img-element */ <img src={c.media} alt="Picture for this post" style={{ width: '100%', maxHeight: 260, objectFit: 'cover', borderRadius: 8 }} />}
                    <div style={row}>
                      <a href={`${c.media}${c.media.includes('?') ? '&' : '?'}download=`} target="_blank" rel="noopener noreferrer" style={{ ...small, textDecoration: 'none' }}>Download</a>
                      {c.status !== 'posted' && <button type="button" style={small} onClick={() => media('remove', c.id)}>Take it off</button>}
                    </div>
                  </div>
                )}
                {c.making && <div role="status" style={{ ...note, marginTop: 6 }}>Making your video. This takes a few minutes; you can carry on.</div>}
                {c.status !== 'posted' && !c.making && studio.prices && (
                  <div style={row}>
                    <button type="button" style={small} disabled={!!busy} onClick={() => media('picture', c.id)}>{busy === `picture:${c.id}` ? 'Making the picture…' : `${c.media ? 'New' : 'Make a'} picture · ${studio.prices.picture} credit${studio.prices.picture === 1 ? '' : 's'}`}</button>
                    {studio.prices.video !== null && <button type="button" style={small} disabled={!!busy} onClick={() => media('video', c.id)}>{busy === `video:${c.id}` ? 'Starting…' : `Make a video · ${studio.prices.video} credits`}</button>}
                  </div>
                )}
                <div style={row}>
                  {c.status === 'suggested' && <button type="button" style={main} disabled={problems.length > 0} onClick={() => change(c.id, { status: 'approved' })}>Approve</button>}
                  {c.status === 'approved' && (
                    <>
                      {c.network !== 'instagram' && <button type="button" style={main} onClick={() => open(c)}>Open {n.label}</button>}
                      <button type="button" style={c.network === 'instagram' ? main : small} onClick={() => copy(c)}>{copied === c.id ? 'Copied' : 'Copy'}</button>
                      {typeof navigator !== 'undefined' && !!navigator.share && <button type="button" style={small} onClick={() => share(c)}>Share</button>}
                      <button type="button" style={small} onClick={() => change(c.id, { status: 'posted' })}>I posted it</button>
                    </>
                  )}
                  {!c.making && <button type="button" style={small} onClick={() => keep(studio.cards.filter(x => x.id !== c.id))}>Remove</button>}
                </div>
                {c.status === 'approved' && <div style={{ ...note, marginTop: 6 }}>{c.network === 'facebook' ? 'Your text is copied when Facebook opens. Paste it, then press Post.' : n.how}{c.media && c.network !== 'instagram' ? ' Download the picture or video first and attach it there.' : ''}</div>}
              </div>
            )
          })}
        </>
      )}
      {problem && <div role="alert" style={{ ...note, color: 'var(--app-bad)' }}>{problem}</div>}
    </div>
  )
}
