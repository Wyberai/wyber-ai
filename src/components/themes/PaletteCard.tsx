'use client';
import type { Palette } from '@/lib/design-palettes';

const sw = (pal: Palette, token: string): string => (pal.tokens[token] ? `hsl(${pal.tokens[token]})` : 'transparent');
const stack = (font: string): string => `'${font}', ${/serif|fraunces|playfair|lora/i.test(font) ? 'Georgia, serif' : 'var(--font-sans)'}`;

/**
 * A palette shown as a small poster of the app it would make: its own headline face, hero wash, button and colour chips,
 * painted entirely from the palette's tokens. Used by the Themes and Suggestions panels.
 */
export function PaletteCard({ pal, state, disabled, onPick, onHover, onLeave }: {
  pal: Palette; state: 'idle' | 'busy' | 'done'; disabled?: boolean;
  onPick: () => void; onHover?: () => void; onLeave?: () => void;
}) {
  return (
    <button type="button" className="pal-card" onClick={onPick} onMouseEnter={onHover} onMouseLeave={onLeave} onFocus={onHover} onBlur={onLeave}
      disabled={disabled} title={pal.vibe} data-state={state} style={{ background: sw(pal, 'background'), color: sw(pal, 'foreground') }}>
      <span className="pal-wash" style={{ background: pal.gradientHero }} aria-hidden="true" />
      <span className="pal-aa" style={{ fontFamily: stack(pal.fontDisplay) }} aria-hidden="true">Aa</span>
      <span className="pal-name" style={{ fontFamily: stack(pal.fontDisplay) }}>{state === 'busy' ? 'Applying…' : state === 'done' ? 'Applied ✓' : pal.label}</span>
      <span className="pal-meta" style={{ color: sw(pal, 'muted-foreground') }}>{pal.fontDisplay} · {pal.mode}</span>
      <span className="pal-row" aria-hidden="true">
        <span className="pal-btn" style={{ background: sw(pal, 'primary'), color: sw(pal, 'primary-foreground') }}>Button</span>
        {['primary', 'accent', 'secondary', 'foreground'].map(t => <i key={t} style={{ background: sw(pal, t) }} />)}
      </span>
    </button>
  );
}
