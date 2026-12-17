'use client';
// General view's top-bar menu: the everyday things that do not need their own button.
import { useEffect, useRef, useState, type CSSProperties } from 'react';

export interface MoreItem { label: string; onClick?: () => void; href?: string; quiet?: boolean }

const row = { display: 'block', width: '100%', textAlign: 'left', padding: '9px 12px', border: 'none', background: 'none', color: 'var(--ide-text)', cursor: 'pointer', fontFamily: 'inherit', fontSize: 13, textDecoration: 'none', borderRadius: 7 } as const;

export function MoreMenu({ label, items, buttonStyle }: { label: string; items: MoreItem[]; buttonStyle: CSSProperties }) {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const escape = (e: KeyboardEvent) => { if (e.key === 'Escape') { setOpen(false); button.current?.focus(); } };
    window.addEventListener('keydown', escape);
    return () => window.removeEventListener('keydown', escape);
  }, [open]);
  return (
    <div style={{ position: 'relative', flexShrink: 0 }}>
      <button ref={button} type="button" aria-haspopup="true" aria-expanded={open} onClick={() => setOpen(v => !v)} style={buttonStyle}>{label}</button>
      {open && (<>
        <div style={{ position: 'fixed', inset: 0, zIndex: 40 }} onClick={() => setOpen(false)} />
        <div style={{ position: 'absolute', top: '100%', right: 0, marginTop: 6, zIndex: 41, width: 240, maxWidth: 'calc(100vw - 24px)', background: 'var(--bg-elevated)', border: '1px solid var(--ide-border)', borderRadius: 10, padding: 6, boxShadow: '0 8px 24px rgba(0,0,0,0.35)' }}>
          {items.map(item => {
            const style = item.quiet ? { ...row, color: 'var(--ide-text3)', fontSize: 12, borderTop: '1px solid var(--ide-border)', borderRadius: 0, marginTop: 4 } : row;
            return item.href
              ? <a key={item.label} href={item.href} target="_blank" rel="noopener noreferrer" onClick={() => setOpen(false)} style={style}>{item.label}</a>
              : <button key={item.label} type="button" onClick={() => { setOpen(false); item.onClick?.(); }} style={style}>{item.label}</button>;
          })}
        </div>
      </>)}
    </div>
  );
}
