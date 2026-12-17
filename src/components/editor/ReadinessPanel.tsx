'use client';
// Launch: is this ready to take to market? One number, what stands in the way, and what to add next.
// Free: it reads the project's own files, the same way the paid checks do, and updates as the project changes.
import { useMemo, useState } from 'react';
import { useEditorStore } from '@/store/editor';
import { isPhoneProject } from '@/lib/is-phone-project';
import { computeReadiness, kindOf, type Item, type Kind } from '@/lib/readiness';

const KIND_TEXT: Record<Kind, string> = { website: 'website', app: 'web app', saas: 'SaaS product', mobile: 'phone app' };
const DOT: Record<string, string> = { critical: 'var(--app-bad)', high: 'var(--app-bad)', medium: 'var(--app-warn)', low: '#8b95a5', info: '#5b9bd5' };
const box = { border: '1px solid var(--ide-border)', borderRadius: 10, padding: 10, marginBottom: 10 } as const;
const small = { padding: '5px 10px', borderRadius: 7, border: '1px solid var(--ide-border)', background: 'none', color: 'var(--ide-text)', fontSize: 12, fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit' } as const;
const note = { fontSize: 12, color: 'var(--ide-text3)', lineHeight: 1.5 } as const;

/** Puts the request in the chat box without sending it: sending costs credits, so the person presses send. */
export function askChat(text: string) {
  window.dispatchEvent(new CustomEvent('wyber-open-panel-tab', { detail: 'chat' }));
  setTimeout(() => window.dispatchEvent(new CustomEvent('wyber-fill-input', { detail: text })), 400);
}

export function ReadinessPanel() {
  const { files, project } = useEditorStore();
  const [open, setOpen] = useState<string | null>(null);
  const kind = kindOf(project?.project_type, isPhoneProject(project, files as never));
  const built = Object.keys(files).length >= 2;
  const r = useMemo(() => (built ? computeReadiness({ kind, name: project?.name ?? '', files: files as never, publishedUrl: (project as { deployed_url?: string; published_url?: string } | null)?.published_url ?? project?.deployed_url ?? null }) : null), [built, kind, files, project]);

  if (!r) return <div style={{ padding: 16, ...note }}>Build your {KIND_TEXT[kind]} first. Then this shows how ready it is to take to customers, what is missing, and what to add next.</div>;

  const tone = r.verdict === 'ready' ? 'var(--app-ok)' : r.verdict === 'almost' ? 'var(--app-warn)' : 'var(--app-bad)';
  const fixFor = (i: Item) => `Fix this in my ${KIND_TEXT[kind]}: ${i.title}. ${i.detail}${i.fix ? ` ${i.fix}` : ''} Keep the design and change only what is needed.`;

  return (
    <div style={{ padding: 14, fontSize: 13, color: 'var(--ide-text)' }}>
      <div style={{ ...box, display: 'flex', gap: 14, alignItems: 'center' }}>
        <div role="img" aria-label={`${r.percent} percent ready`} style={{ width: 76, height: 76, borderRadius: '50%', flexShrink: 0, display: 'grid', placeItems: 'center', background: `conic-gradient(${tone} ${r.percent * 3.6}deg, var(--ide-border) 0)` }}>
          <div style={{ width: 58, height: 58, borderRadius: '50%', background: 'var(--bg-base)', display: 'grid', placeItems: 'center', fontWeight: 800, fontSize: 18 }}>{r.percent}%</div>
        </div>
        <div>
          <div style={{ fontWeight: 700 }}>{r.headline}</div>
          <div style={note}>Your {KIND_TEXT[kind]}, checked against what customers and stores expect. Free, and it updates as you build.</div>
        </div>
      </div>

      <div style={{ fontWeight: 700, margin: '4px 0 6px' }}>What is missing{r.missing.length ? ` (${r.missing.length})` : ''}</div>
      {r.missing.length === 0 && <div style={{ ...box, ...note }}>Nothing in the files stands in the way. Read what was not checked below before you launch.</div>}
      {r.missing.map(i => (
        <div key={`${i.area}:${i.id}`} style={box}>
          <div style={{ display: 'flex', gap: 8, alignItems: 'baseline' }}>
            <span aria-hidden style={{ width: 8, height: 8, borderRadius: '50%', background: DOT[i.severity], flexShrink: 0, position: 'relative', top: -1 }} />
            <div style={{ fontWeight: 600, flex: 1 }}>{i.title}</div>
            <span style={note}>{i.severity}</span>
          </div>
          <div style={{ ...note, margin: '4px 0 8px' }}>{i.detail}</div>
          <button type="button" style={small} onClick={() => askChat(fixFor(i))}>Ask the chat to fix it</button>
        </div>
      ))}

      <div style={{ fontWeight: 700, margin: '12px 0 6px' }}>How each part scores</div>
      <div style={box}>
        {r.areas.map(a => (
          <div key={a.id} style={{ marginBottom: 8 }}>
            <button type="button" aria-expanded={open === a.id} onClick={() => setOpen(open === a.id ? null : a.id)} style={{ all: 'unset', cursor: 'pointer', display: 'block', width: '100%' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12 }}><span>{a.label}</span><span style={note}>{a.score}%</span></div>
              <div style={{ height: 6, borderRadius: 3, background: 'var(--ide-border)', marginTop: 3 }}><div style={{ height: 6, borderRadius: 3, width: `${a.score}%`, background: a.score >= 80 ? 'var(--app-ok)' : a.score >= 50 ? 'var(--app-warn)' : 'var(--app-bad)' }} /></div>
            </button>
            {open === a.id && (
              <ul style={{ margin: '6px 0 0', paddingLeft: 16, ...note }}>
                {a.items.map(i => <li key={i.id}>{i.title}</li>)}
                {a.passed.map(p => <li key={p} style={{ color: 'var(--app-ok)' }}>{p}</li>)}
                {a.items.length + a.passed.length === 0 && <li>Nothing to judge here yet.</li>}
              </ul>
            )}
          </div>
        ))}
      </div>

      {r.next.length > 0 && (
        <>
          <div style={{ fontWeight: 700, margin: '12px 0 6px' }}>What to add next</div>
          {r.next.map(n => (
            <div key={n.id} style={box}>
              <div style={{ fontWeight: 600 }}>{n.label}</div>
              <div style={{ ...note, margin: '2px 0 8px' }}>{n.why}</div>
              <button type="button" style={small} onClick={() => askChat(n.ask)}>Ask the chat to add it</button>
            </div>
          ))}
        </>
      )}

      <details style={{ ...box, marginTop: 12 }}>
        <summary style={{ cursor: 'pointer', fontWeight: 600 }}>What this does not check</summary>
        <ul style={{ margin: '8px 0 0', paddingLeft: 16, ...note }}>{r.notChecked.map(t => <li key={t}>{t}</li>)}</ul>
      </details>
    </div>
  );
}
