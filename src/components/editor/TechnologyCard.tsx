'use client';
import { techFacts } from '@/lib/tech-facts';

// Developer view only (it sits inside the Knowledge panel's Developer block). Says what the project is built with and where it can
// go. It lists what is not available yet instead of offering a choice that would change nothing.
export function TechnologyCard({ projectType }: { projectType?: string | null }) {
  const f = techFacts(projectType);
  const small = { margin: '2px 0 0', fontSize: 12, lineHeight: 1.5, color: 'var(--ide-text2)' } as const;
  const label = { fontSize: 11, fontWeight: 700, letterSpacing: '0.04em', textTransform: 'uppercase', color: 'var(--ide-text3)', margin: '8px 0 0' } as const;
  return (
    <div data-testid="technology-card" style={{ margin: '0 14px 10px', padding: '10px 12px', border: '1px solid var(--ide-border)', borderRadius: 8, background: 'var(--bg-surface)' }}>
      <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--ide-text)' }}>Technology</div>
      <p style={label}>Built with</p>
      <p style={small}>{f.builtWith}</p>
      <p style={label}>Take it elsewhere</p>
      {f.takeItElsewhere.map(x => <p key={x} style={small}>• {x}</p>)}
      <p style={label}>Not available yet</p>
      <p style={small}>{f.notAvailableYet.join(', ')}. Tell us which one you need in the Feedback panel.</p>
      <p style={label}>Good to know</p>
      {f.goodToKnow.map(x => <p key={x} style={small}>• {x}</p>)}
    </div>
  );
}
