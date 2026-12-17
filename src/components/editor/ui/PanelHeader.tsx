'use client';
import type { ReactNode } from 'react';
import { MicroLabel } from './MicroLabel';

/**
 * Standard right-panel header, shared by every tool panel (chat, database, security, SEO, payments...). Large display title, mono
 * micro-description and an accent-tinted icon tile, in the homepage's language. Colours are the --app-* tokens (both themes).
 */
export function PanelHeader({ icon, title, desc, right }: { icon?: ReactNode; title: string; desc?: string; right?: ReactNode }) {
  return (
    <div className="ed-phead" style={{ padding: '18px 20px 14px', borderBottom: '1px solid var(--ide-border)', flexShrink: 0, display: 'flex', alignItems: 'center', gap: 13, background: 'transparent' }}>
      {icon && (
        <span style={{ display: 'grid', placeItems: 'center', width: 40, height: 40, borderRadius: 13, color: 'var(--app-accent)', background: 'var(--app-accent-soft)', flexShrink: 0 }}>
          {icon}
        </span>
      )}
      <div style={{ flex: 1, minWidth: 0 }}>
        <h2 style={{ margin: 0, fontFamily: 'var(--font-display)', fontSize: 20, fontWeight: 640, color: 'var(--ide-text)', letterSpacing: '-0.03em', lineHeight: 1.1 }}>{title}</h2>
        {desc && <MicroLabel style={{ display: 'block', marginTop: 4, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{desc}</MicroLabel>}
      </div>
      {right}
    </div>
  );
}
