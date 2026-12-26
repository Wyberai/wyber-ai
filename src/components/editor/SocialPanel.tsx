'use client';
// Social media: posts written for the project, one per network, each opened on its network with the text ready.
// Works for the simple and developer views alike. Nothing is posted from here: the person edits, then presses Post on the network.
// (We never sign in to their accounts or post for them: they post, then bring back the network's own report and we read it.)
import { useEffect, useMemo, useState } from 'react';
import { useEditorStore } from '@/store/editor';
import { GOALS, type Idea } from '@/lib/social/draft';
import { NETWORKS, lengthOf, openLink, problemsWith, type NetworkId, type Post } from '@/lib/social/networks';
import { askChat } from './ReadinessPanel';
import { ReportAnalyzer, SOCIAL_STEPS } from './ReportAnalyzer';
import { SocialStudio } from './SocialStudio';
import { CompetitorWatch } from './CompetitorWatch';
import { VIEW_EVENT, firstView, type SocialView } from '@/lib/social/view';
import { socialStudioOffered } from '@/lib/social/studio';
import { ErrorBoundary } from '@/components/shared/ErrorBoundary';

const box = { border: '1px solid var(--ide-border)', borderRadius: 10, padding: 10, marginBottom: 10 } as const;
const small = { padding: '5px 10px', borderRadius: 7, border: '1px solid var(--ide-border)', background: 'none', color: 'var(--ide-text)', fontSize: 12, fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit' } as const;
const primary = { ...small, background: 'var(--accent, var(--app-accent))', borderColor: 'var(--accent, var(--app-accent))', color: 'var(--app-text)' } as const;
const field = { width: '100%', padding: '7px 8px', borderRadius: 8, border: '1px solid var(--ide-border)', background: 'var(--ide-bg, #0d0d14)', color: 'var(--ide-text)', fontSize: 13, fontFamily: 'inherit', boxSizing: 'border-box' } as const;
const note = { fontSize: 12, color: 'var(--ide-text3)', lineHeight: 1.5 } as const;
/** Saves text as a file on the person's own computer. */
function saveText(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }));
  const a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
/** Saves the picture or video, whichever address it lives at. Falls back to opening it, where the browser will not let a page save it. */
async function saveMedia(url: string, name: string) {
  try {
    const res = await fetch(url);
    if (!res.ok) throw new Error('no');
    const blob = await res.blob();
    const href = URL.createObjectURL(blob);
    const a = document.createElement('a'); a.href = href; a.download = name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(href), 2000);
  } catch { window.open(url, '_blank', 'noopener,noreferrer'); }
}
const ext = (u: string) => /\.(mp4|webm|mov|jpe?g|png|webp)(\?|$)/i.exec(u)?.[1]?.toLowerCase() ?? 'jpg';
const isVideo = (u: string) => /\.(mp4|webm|mov)(\?|$)/i.test(u);

export function SocialPanel({ projectId }: { projectId?: string }) {
  const { project } = useEditorStore();
  const [picked, setPicked] = useState<NetworkId[]>(['linkedin', 'facebook', 'instagram', 'x']);
  const [goal, setGoal] = useState('');
  const [posts, setPosts] = useState<Partial<Record<NetworkId, Post>>>({});
  const [media, setMedia] = useState('');
  const [link, setLink] = useState('');
  const [ideas, setIdeas] = useState<Idea[]>([]);
  const [busy, setBusy] = useState('');
  const [message, setMessage] = useState<{ bad: boolean; text: string } | null>(null);
  const [copied, setCopied] = useState('');

  const published = (project as { published_url?: string; deployed_url?: string } | null)?.published_url ?? project?.deployed_url ?? '';
  useEffect(() => { setLink(l => l || published || ''); }, [published]);
  useEffect(() => { try { const v = sessionStorage.getItem(`wyber-video-${projectId}`); if (v) setMedia(m => m || v); } catch { /* private mode */ } }, [projectId]);

  const toggle = (id: NetworkId) => setPicked(p => (p.includes(id) ? p.filter(x => x !== id) : [...p, id]));
  const call = async (body: Record<string, unknown>) => {
    const res = await fetch('/api/social/draft', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ projectId, ...body }) }).catch(() => null);
    return { ok: !!res?.ok, data: ((await res?.json().catch(() => null)) ?? {}) as Record<string, unknown> };
  };

  const write = async () => {
    if (!picked.length) { setMessage({ bad: true, text: 'Pick at least one network.' }); return; }
    setBusy('write'); setMessage(null);
    const r = await call({ networks: picked, goal });
    setBusy('');
    if (!r.ok) { setMessage({ bad: true, text: String(r.data.error ?? 'Could not write the posts just now.') }); return; }
    setPosts(r.data.drafts as Partial<Record<NetworkId, Post>>);
  };
  const plan = async () => {
    setBusy('plan'); setMessage(null);
    const r = await call({ action: 'ideas' });
    setBusy('');
    if (!r.ok) { setMessage({ bad: true, text: String(r.data.error ?? 'Could not plan the week just now.') }); return; }
    setIdeas(r.data.ideas as Idea[]);
  };

  const upload = async (file: File) => {
    const okType = /^(video\/(mp4|webm|quicktime)|image\/(jpeg|png|webp))$/.test(file.type);
    if (!okType || file.size > 25 * 1024 * 1024) { setMessage({ bad: true, text: 'Use a JPG, PNG or WebP picture, or an MP4 or WebM video, under 25 MB.' }); return; }
    setBusy('upload'); setMessage(null);
    try {
      const { createClient } = await import('@/lib/supabase/client');
      const supabase = createClient();
      const path = `${projectId}/social-${Date.now()}-${file.name.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
      const { error } = await supabase.storage.from('project-assets').upload(path, file, { contentType: file.type, upsert: false });
      if (error) throw error;
      setMedia(supabase.storage.from('project-assets').getPublicUrl(path).data.publicUrl);
    } catch { setMessage({ bad: true, text: 'The upload did not work. Try a smaller file, or paste a link.' }); }
    finally { setBusy(''); }
  };

  const setPost = (id: NetworkId, patch: Partial<Post>) => setPosts(p => ({ ...p, [id]: { ...(p[id] ?? { text: '' }), ...patch } }));
  const copy = async (id: NetworkId) => {
    const p = posts[id]; if (!p) return;
    try { await navigator.clipboard.writeText(id === 'reddit' && p.title ? `${p.title}\n\n${p.text}` : p.text); setCopied(id); setTimeout(() => setCopied(''), 1800); } catch { /* clipboard blocked */ }
  };
  const [view, setView] = useState<SocialView>(firstView);
  const [idea, setIdea] = useState('');
  useEffect(() => {
    const show = (e: Event) => setView((e as CustomEvent).detail as SocialView);
    window.addEventListener(VIEW_EVENT, show);
    return () => window.removeEventListener(VIEW_EVENT, show);
  }, []);
  const open = (id: NetworkId) => {
    const p = posts[id]; if (!p) return;
    const href = openLink(id, p, link);
    if (href) window.open(href, '_blank', 'noopener,noreferrer');
  };

  const shown = useMemo(() => NETWORKS.filter(n => posts[n.id]), [posts]);
  if (!projectId) return <div style={{ padding: 16, ...note }}>Open a project to write posts for it.</div>;

  const offered = socialStudioOffered();
  const switcher = offered && (
    <div role="tablist" style={{ display: 'flex', gap: 6, marginBottom: 12 }}>
      {([['social', 'Social media'], ['competitors', 'Competitor watch']] as const).map(([id, label]) => <button key={id} type="button" role="tab" aria-selected={view === id} style={{ ...small, flex: 1, borderColor: view === id ? 'var(--app-accent)' : 'var(--ide-border)' }} onClick={() => { setView(id); setIdea(''); }}>{label}</button>)}
    </div>
  );
  if (offered && view === 'competitors') {
    return (
      <div style={{ padding: 14, fontSize: 13, color: 'var(--ide-text)' }}>
        {switcher}
        <ErrorBoundary fallbackMessage="Competitor watch is unavailable right now."><CompetitorWatch projectId={projectId} onPost={t => { setIdea(t); setView('social'); }} /></ErrorBoundary>
      </div>
    );
  }

  return (
    <div style={{ padding: 14, fontSize: 13, color: 'var(--ide-text)' }}>
      {switcher}
      {offered && <ErrorBoundary fallbackMessage="Social Studio is unavailable right now."><SocialStudio projectId={projectId} link={link} idea={idea} /></ErrorBoundary>}
      <div style={{ fontWeight: 700, marginBottom: 2 }}>{socialStudioOffered() ? 'Write one post for every network' : 'Social media posts'}</div>
      <div style={{ ...note, marginBottom: 10 }}>We write a post for each network in its own style, from what your project is about. You edit it, add a picture or video, and open the network with it ready.</div>

      <div style={box}>
        <div style={{ ...note, marginBottom: 6 }}>Where will you post?</div>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 10 }}>
          {NETWORKS.map(n => <button key={n.id} type="button" aria-pressed={picked.includes(n.id)} style={{ ...small, borderColor: picked.includes(n.id) ? 'var(--accent, var(--app-accent))' : 'var(--ide-border)', background: picked.includes(n.id) ? 'rgba(14,165,233,0.12)' : 'none' }} onClick={() => toggle(n.id)}>{n.label}</button>)}
        </div>
        <div style={{ ...note, marginBottom: 6 }}>What is the post about?</div>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 8 }}>
          {GOALS.map(g => <button key={g.id} type="button" style={small} onClick={() => setGoal(g.say)}>{g.label}</button>)}
        </div>
        <textarea value={goal} onChange={e => setGoal(e.target.value)} rows={3} maxLength={400} placeholder="For example: we now deliver on Sundays in Baner" aria-label="What the post is about" style={{ ...field, resize: 'vertical' }} />
        <div style={{ display: 'flex', gap: 8, marginTop: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <button type="button" style={primary} disabled={busy === 'write'} onClick={write}>{busy === 'write' ? 'Writing…' : Object.keys(posts).length ? 'Write again' : 'Write my posts'}</button>
          <button type="button" style={small} disabled={busy === 'plan'} onClick={plan}>{busy === 'plan' ? 'Planning…' : 'Plan my week'}</button>
          <span style={note}>Free. Nothing is posted until you press Post on the network.</span>
        </div>
      </div>

      {ideas.length > 0 && (
        <div style={box}>
          <div style={{ fontWeight: 600, marginBottom: 6 }}>This week</div>
          {ideas.map(i => (
            <div key={i.day} style={{ display: 'flex', gap: 8, alignItems: 'baseline', marginBottom: 6 }}>
              <span style={{ ...note, width: 74, flexShrink: 0 }}>{i.day}</span>
              <span style={{ flex: 1 }}>{i.idea} <span style={note}>({NETWORKS.find(n => n.id === i.network)?.label})</span></span>
              <button type="button" style={small} onClick={() => { setGoal(i.idea); setPicked(p => (p.includes(i.network) ? p : [...p, i.network])); }}>Use</button>
            </div>
          ))}
        </div>
      )}

      <div style={box}>
        <div style={{ fontWeight: 600, marginBottom: 6 }}>Picture or video</div>
        {media ? (
          <div style={{ marginBottom: 8 }}>
            {isVideo(media) ? <video src={media} controls muted playsInline style={{ width: '100%', maxHeight: 180, borderRadius: 8, background: 'var(--app-on-solid)' }} /> : /* eslint-disable-next-line @next/next/no-img-element */ <img src={media} alt="Attached to your posts" style={{ width: '100%', maxHeight: 180, objectFit: 'cover', borderRadius: 8 }} />}
          </div>
        ) : <div style={{ ...note, marginBottom: 8 }}>Add one from your computer, paste a link, or use a video you made in Media.</div>}
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          <label style={{ ...small, display: 'inline-block' }}>{busy === 'upload' ? 'Uploading…' : 'Upload'}<input type="file" accept="image/jpeg,image/png,image/webp,video/mp4,video/webm,video/quicktime" hidden onChange={e => { const f = e.target.files?.[0]; if (f) void upload(f); e.target.value = ''; }} /></label>
          <button type="button" style={small} onClick={() => window.dispatchEvent(new CustomEvent('wyber-open-panel-tab', { detail: 'images' }))}>Make a video in Media</button>
          {media && <button type="button" style={small} onClick={() => setMedia('')}>Remove</button>}
        </div>
        <input value={media} onChange={e => setMedia(e.target.value.trim())} placeholder="Or paste a link to a picture or video (https://…)" aria-label="Media link" style={{ ...field, marginTop: 8 }} />
        <input value={link} onChange={e => setLink(e.target.value.trim())} placeholder="Your website address, added to the post" aria-label="Website address" style={{ ...field, marginTop: 6 }} />
      </div>

      {message && <div role="status" style={{ ...note, color: message.bad ? 'var(--app-bad)' : 'var(--ide-text2)', marginBottom: 10 }}>{message.text}</div>}

      {shown.length > 0 && (
        <div style={{ ...box, display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <button type="button" style={primary} onClick={() => { shown.forEach((n, i) => setTimeout(() => saveText(`${n.id}-post.txt`, n.id === 'reddit' && posts[n.id]?.title ? `${posts[n.id]!.title}\n\n${posts[n.id]!.text}` : posts[n.id]!.text), i * 250)); if (media) setTimeout(() => void saveMedia(media, `post-media.${ext(media)}`), shown.length * 250); }}>Download everything</button>
          <span style={note}>One text file for each network{media ? ', and the picture or video' : ''}. Then post each one from your own account.</span>
        </div>
      )}

      {shown.map(n => {
        const p = posts[n.id]!;
        const problems = problemsWith(n.id, { ...p, media });
        const len = lengthOf(n.id, p.text);
        return (
          <div key={n.id} style={box}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
              <strong>{n.label}</strong>
              <span style={{ ...note, color: len > n.maxChars ? 'var(--app-bad)' : undefined }}>{len} / {n.maxChars}</span>
            </div>
            {n.titleMax && <input value={p.title ?? ''} onChange={e => setPost(n.id, { title: e.target.value })} placeholder="Title" aria-label={`${n.label} title`} style={{ ...field, marginBottom: 6 }} />}
            <textarea value={p.text} onChange={e => setPost(n.id, { text: e.target.value })} rows={Math.min(12, Math.max(4, Math.ceil(p.text.length / 48)))} aria-label={`${n.label} post`} style={{ ...field, resize: 'vertical' }} />
            {problems.length > 0 && <ul style={{ margin: '6px 0 0', paddingLeft: 16, ...note, color: 'var(--app-warn)' }}>{problems.map(t => <li key={t}>{t}</li>)}</ul>}
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 8 }}>
              {n.id !== 'instagram' && <button type="button" style={primary} onClick={() => open(n.id)}>Open {n.label}</button>}
              <button type="button" style={small} onClick={() => copy(n.id)}>{copied === n.id ? 'Copied' : 'Copy'}</button>
              <button type="button" style={small} onClick={() => saveText(`${n.id}-post.txt`, n.id === 'reddit' && p.title ? `${p.title}\n\n${p.text}` : p.text)}>Download text</button>
              {media && <button type="button" style={small} onClick={() => void saveMedia(media, `${n.id}-media.${ext(media)}`)}>Download media</button>}
              <button type="button" style={small} onClick={() => askChat(`Rewrite this ${n.label} post to sound more like us, keep it under ${n.maxChars} characters and keep it honest:\n\n${p.text}`)}>Ask the chat to improve it</button>
            </div>
            <div style={{ ...note, marginTop: 6 }}>{n.how}</div>
          </div>
        );
      })}

      <div style={{ ...box, background: 'rgba(14,165,233,0.05)' }}>
        <div style={{ fontWeight: 600, marginBottom: 4 }}>You stay in control</div>
        <div style={note}>We never sign in to your social accounts and never post for you. Download the text and the picture or video, post from your own account, and a week or two later bring back the report each network gives you. We will read it and tell you what worked.</div>
      </div>

      <ReportAnalyzer projectId={projectId} kind="social" title="Learn from your posts" intro="Add the report from LinkedIn, Facebook, Instagram or X. We find your best posts, the days that work and what to write next." steps={SOCIAL_STEPS} />
    </div>
  );
}
