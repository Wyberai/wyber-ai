'use client';
// Themes panel — token-level rethemes at 0 credits (the selling point).
//
// The old panel piped a text prompt into the chat lane, burning LLM credits
// for what is a pure token swap. This one edits src/index.css's :root block
// directly (lib/app-theme.ts): instant preview via the selection bridge's
// wyber-apply-theme <style> upsert, then a normal setFiles rebuild + project
// save. Publish parity is automatic — index.css is the publish source.
import { useMemo, useState } from 'react';
import { useEditorStore } from '@/store/editor';
import { PALETTES, type Palette } from '@/lib/design-palettes';
import {
  parseAppTheme, paletteToTheme,
  hexToHslChannels, hslChannelsToHex,
  DARK_SCAFFOLD, LIGHT_SCAFFOLD, CURATED_FONTS, type AppTheme,
} from '@/lib/app-theme';
import { GlowButton, MicroLabel, EmptyState } from '@/components/editor/ui';
import { previewTheme, applyThemeToProject } from '@/lib/theme-apply';
import { PaletteCard } from './PaletteCard';

export function ThemePanel() {
  const { files } = useEditorStore();

  const indexCssFile = files['src/index.css'] as { content?: string } | undefined;
  const hasApp = Object.keys(files).length >= 2 && indexCssFile !== undefined;
  const current = useMemo(() => parseAppTheme(indexCssFile?.content ?? ''), [indexCssFile?.content]);

  const [mode, setMode] = useState<'all' | 'light' | 'dark'>('all');
  const [saving, setSaving] = useState<string | null>(null); // palette id / 'custom' being applied
  const [savedFlash, setSavedFlash] = useState<string | null>(null);
  // Custom builder draft — starts from whatever the app currently uses.
  const [draft, setDraft] = useState<AppTheme | null>(null);
  const effectiveDraft: AppTheme = draft ?? {
    tokens: { ...(Object.keys(current.tokens).length ? current.tokens : DARK_SCAFFOLD) },
    radius: current.radius ?? '0.75rem',
    fontSans: current.fontSans ?? 'Switzer',
    fontDisplay: current.fontDisplay ?? 'General Sans',
  };

  // The one write path (shared with SuggestionsPanel — see theme-apply.ts):
  // instant preview → rewrite index.css → setFiles (auto rebuild) → PATCH
  // /api/projects. No LLM anywhere.
  const applyTheme = async (theme: AppTheme, id: string) => {
    if (!hasApp || saving) return;
    setSaving(id);
    try {
      // applyThemeToProject only resolves true on an actual confirmed save
      // (persistProjectFiles already posts its own chat warning on a
      // conflict/exhausted retry) — only flash "Applied" on that, so this
      // panel never claims success for a change that didn't reach the server
      // (that silent-lie was the root cause of themes reverting after publish).
      const saved = await applyThemeToProject(theme);
      if (saved) {
        setSavedFlash(id);
        setTimeout(() => setSavedFlash(prev => (prev === id ? null : prev)), 1600);
      }
    } finally {
      setSaving(null);
    }
  };

  const updateDraft = (patch: Partial<AppTheme> & { tokens?: Record<string, string> }) => {
    const next: AppTheme = {
      ...effectiveDraft,
      ...patch,
      tokens: { ...effectiveDraft.tokens, ...(patch.tokens ?? {}) },
    };
    setDraft(next);
    previewTheme(next); // live, rebuild-free
  };

  const setDraftColor = (token: string, hex: string) => {
    const channels = hexToHslChannels(hex);
    // Keep paired foregrounds legible when the surface flips brightness.
    const patch: Record<string, string> = { [token]: channels };
    if (token === 'primary') patch['ring'] = channels;
    updateDraft({ tokens: patch });
  };

  const radiusRem = parseFloat((effectiveDraft.radius ?? '0.75rem').replace('rem', '')) || 0.75;

  const selectStyle = {
    width: '100%', padding: '6px 9px', borderRadius: 7, border: '1px solid var(--ide-border)',
    background: 'var(--bg-elevated)', color: 'var(--ide-text)', fontSize: 12, outline: 'none',
    fontFamily: 'var(--font-sans)', cursor: 'pointer',
  } as const;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', background: 'var(--bg-base)' }}>
      {/* The live gallery of page designs (headers, heroes, features and more). Browsing is free. */}
      <a href="/components" target="_blank" rel="noreferrer" style={{ padding: '8px 12px', borderBottom: '1px solid var(--ide-border)', fontSize: 12, color: 'var(--app-accent)', textDecoration: 'none', flexShrink: 0 }}>
        Browse page design options ↗
      </a>

      {!hasApp ? (
        <EmptyState
          icon={<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"/><path d="M12 2a15.3 15.3 0 014 10 15.3 15.3 0 01-4 10M12 2a15.3 15.3 0 00-4 10 15.3 15.3 0 004 10M2 12h20"/></svg>}
          title="No app to theme yet"
          hint="Build something first — then swap its entire look here instantly, free."
        />
      ) : (
        <div style={{ flex: 1, overflowY: 'auto', padding: '10px 12px', display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <MicroLabel>App theme · 30 curated palettes</MicroLabel>
            <MicroLabel color="var(--brand-accent)">0 credits</MicroLabel>
          </div>

          <div role="group" aria-label="Show" style={{ display: 'flex', gap: 6 }}>
            {(['all', 'light', 'dark'] as const).map(m => (
              <button key={m} type="button" aria-pressed={mode === m} onClick={() => setMode(m)}
                style={{ padding: '6px 14px', borderRadius: 999, border: '1px solid var(--app-line-2)', background: mode === m ? 'var(--app-text)' : 'transparent', color: mode === m ? 'var(--app-bg)' : 'var(--app-text-2)', fontSize: 12, fontWeight: 650, cursor: 'pointer', fontFamily: 'inherit', textTransform: 'capitalize' }}>
                {m}
              </button>
            ))}
          </div>
          <div className="pal-grid">
            {PALETTES.filter(p => mode === 'all' || p.mode === mode).map((pal: Palette) => (
              <PaletteCard key={pal.id} pal={pal} disabled={!!saving} state={saving === pal.id ? 'busy' : savedFlash === pal.id ? 'done' : 'idle'}
                onPick={() => { setDraft(null); applyTheme(paletteToTheme(pal), pal.id); }} />
            ))}
          </div>

          {/* Custom builder */}
          <div style={{ borderTop: '1px solid var(--ide-border)', paddingTop: 12, display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <MicroLabel>Custom</MicroLabel>
              <div style={{ display: 'flex', gap: 5 }}>
                <button onClick={() => updateDraft({ tokens: { ...DARK_SCAFFOLD } })}
                  style={{ fontSize: 12, padding: '3px 9px', borderRadius: 6, border: '1px solid var(--ide-border)', background: 'transparent', color: 'var(--ide-text3)', cursor: 'pointer', fontWeight: 600 }}>
                  ◑ Dark base
                </button>
                <button onClick={() => updateDraft({ tokens: { ...LIGHT_SCAFFOLD } })}
                  style={{ fontSize: 12, padding: '3px 9px', borderRadius: 6, border: '1px solid var(--ide-border)', background: 'transparent', color: 'var(--ide-text3)', cursor: 'pointer', fontWeight: 600 }}>
                  ☀ Light base
                </button>
              </div>
            </div>

            {/* Color pickers — live preview on change, no rebuild */}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 7 }}>
              {([['primary', 'Primary'], ['background', 'Background'], ['foreground', 'Text'], ['accent', 'Accent']] as const).map(([token, label]) => (
                <label key={token} style={{ display: 'flex', alignItems: 'center', gap: 7, padding: '6px 8px', borderRadius: 8, border: '1px solid var(--ide-border)', background: 'var(--bg-surface)', cursor: 'pointer' }}>
                  <input
                    type="color"
                    value={hslChannelsToHex(effectiveDraft.tokens[token] ?? '0 0% 50%')}
                    onChange={e => setDraftColor(token, e.target.value)}
                    style={{ width: 22, height: 22, border: 'none', background: 'transparent', padding: 0, cursor: 'pointer' }}
                  />
                  <span style={{ fontSize: 12, color: 'var(--ide-text2)', fontWeight: 600 }}>{label}</span>
                </label>
              ))}
            </div>

            {/* Fonts — curated menu only (every face ships with every app) */}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 7 }}>
              <div>
                <MicroLabel style={{ display: 'block', marginBottom: 4 }}>Heading font</MicroLabel>
                <select value={effectiveDraft.fontDisplay ?? 'General Sans'} onChange={e => updateDraft({ fontDisplay: e.target.value })} style={selectStyle}>
                  {CURATED_FONTS.display.map(f => <option key={f} value={f}>{f}</option>)}
                </select>
              </div>
              <div>
                <MicroLabel style={{ display: 'block', marginBottom: 4 }}>Body font</MicroLabel>
                <select value={effectiveDraft.fontSans ?? 'Switzer'} onChange={e => updateDraft({ fontSans: e.target.value })} style={selectStyle}>
                  {CURATED_FONTS.sans.map(f => <option key={f} value={f}>{f}</option>)}
                </select>
              </div>
            </div>

            {/* Radius */}
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
                <MicroLabel>Corner radius</MicroLabel>
                <MicroLabel color="var(--ide-text2)">{radiusRem.toFixed(2)}rem</MicroLabel>
              </div>
              <input
                type="range" min={0} max={1.5} step={0.125} value={radiusRem}
                onChange={e => updateDraft({ radius: `${e.target.value}rem` })}
                style={{ width: '100%', accentColor: 'var(--brand-accent)' }}
              />
            </div>

            <GlowButton
              onClick={() => applyTheme(effectiveDraft, 'custom')}
              disabled={!!saving}
              style={{ width: '100%' }}
            >
              {saving === 'custom' ? 'Applying…' : savedFlash === 'custom' ? '✓ Applied to your app' : 'Apply custom theme'}
            </GlowButton>
            <MicroLabel style={{ textAlign: 'center', textTransform: 'none', letterSpacing: '0.02em' }}>
              Changes preview instantly · saved to your app on Apply · publish picks them up automatically
            </MicroLabel>
          </div>
        </div>
      )}
    </div>
  );
}
