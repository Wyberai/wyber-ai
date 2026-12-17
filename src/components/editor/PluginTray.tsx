'use client';
import { useState } from 'react';
import { businessPlugins, pluginCount, type Plugin } from '@/lib/business-plugins';
import { ConnectCard } from './ConnectCard';

// Beside the chat box in General and Developer views alike: everything a business can plug in, without hunting through panels.
export function PluginTray({ phone, projectId, onAsk }: { phone: boolean; projectId?: string; onAsk: (request: string) => void }) {
  const [open, setOpen] = useState(false);
  const [connecting, setConnecting] = useState('');

  const pick = (p: Plugin) => {
    // A sign-in service is set up right here, so the list stays open.
    if (p.connect) { setConnecting(p.connect); return; }
    setOpen(false);
    if (p.ask) onAsk(p.ask);
    else if (p.open) window.dispatchEvent(new CustomEvent('wyber-open-panel-tab', { detail: p.open }));
  };

  return (
    <div style={{ marginBottom: 6 }}>
      {open && (
        <div role="region" aria-label="Business plugins" style={{ maxHeight: 280, overflowY: 'auto', border: '1px solid var(--ide-border)', borderRadius: 10, background: 'var(--bg-elevated)', padding: '4px 10px 10px', marginBottom: 6 }}>
          {connecting && projectId && <ConnectCard projectId={projectId} id={connecting} onBack={() => setConnecting('')} />}
          {!connecting && businessPlugins(phone).map(group => (
            <div key={group.job}>
              <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.04em', textTransform: 'uppercase', color: 'var(--ide-text3)', margin: '10px 0 4px' }}>{group.job}</div>
              {group.plugins.map(p => (
                <button key={p.name} type="button" onClick={() => pick(p)}
                  style={{ display: 'flex', width: '100%', alignItems: 'center', gap: 8, textAlign: 'left', background: 'none', border: 'none', borderRadius: 6, padding: '5px 0', cursor: 'pointer', color: 'inherit', fontFamily: 'inherit' }}>
                  <span style={{ flex: 1, minWidth: 0 }}>
                    <span style={{ display: 'block', fontSize: 13, fontWeight: 600, color: 'var(--ide-text)' }}>{p.name}</span>
                    <span style={{ display: 'block', fontSize: 12, color: 'var(--ide-text3)', lineHeight: 1.35 }}>{p.does}</span>
                  </span>
                  <span style={{ flexShrink: 0, fontSize: 11, fontWeight: 700, padding: '2px 7px', borderRadius: 999, border: '1px solid var(--ide-border)', color: p.how === 'Your key' || p.how === 'AI adds it' ? 'var(--ide-text2)' : 'var(--app-accent)' }}>{p.how}</span>
                </button>
              ))}
            </div>
          ))}
        </div>
      )}
      <button type="button" aria-expanded={open} onClick={() => setOpen(v => !v)}
        style={{ fontSize: 12, fontWeight: 700, padding: '4px 10px', borderRadius: 6, border: '1px solid var(--ide-border)', background: 'transparent', color: 'var(--ide-text2)', cursor: 'pointer', fontFamily: 'var(--font-sans)' }}>
        Business plugins · {pluginCount(phone)} {open ? '▾' : '▸'}
      </button>
    </div>
  );
}
