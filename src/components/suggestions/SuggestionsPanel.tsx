'use client';
// Ambient design suggestions — proactive, 0-credit palette variations for the
// currently-open app. ThemePanel is reactive (browse all 30, pick one);
// this is the ambient counterpart (a curated, prompt-matched batch you can
// preview for free by hovering, with zero risk of losing your saved look).
//
// This is the free counter to competitors' credit-metered "ambient
// intelligence" suggestion loops: hovering costs nothing (pure postMessage,
// no network), and only "Keep" writes anything. See theme-apply.ts for the
// shared write path with ThemePanel.
import { useEffect, useMemo, useRef, useState } from 'react';
import { useEditorStore } from '@/store/editor';
import { pickPaletteOptions, type Palette } from '@/lib/design-palettes';
import { parseAppTheme, paletteToTheme } from '@/lib/app-theme';
import { previewTheme, applyThemeToProject } from '@/lib/theme-apply';
import { MicroLabel, EmptyState } from '@/components/editor/ui';
import { PaletteCard } from '@/components/themes/PaletteCard';

const BATCH_SIZE = 4;

// Things most apps still need after the first build. An idea is offered only while nothing in the code already does it.
const IDEAS: { title: string; why: string; has: RegExp; prompt: string }[] = [
  { title: 'A contact or enquiry form', why: 'Give visitors a way to reach you and keep what they send.', has: /contact[-_ ]?(form|us)|enquir/i, prompt: 'Add a contact form with name, email and message, validation, and a clear confirmation. Store submissions.' },
  { title: 'Sign in and accounts', why: 'Let each person see only their own data.', has: /signIn|sign[-_ ]?in|useAuth|supabase\.auth/i, prompt: 'Add email sign-up and sign-in, and make each user see only their own data.' },
  { title: 'Save data in a database', why: 'What people enter should still be there tomorrow.', has: /supabase|wybercloud|createClient\(/i, prompt: 'Store the app data in the database instead of in memory, with proper access rules.' },
  { title: 'WhatsApp button', why: 'The quickest way for a customer to ask a question.', has: /wa\.me|whatsapp/i, prompt: 'Add a WhatsApp chat button that opens a pre-filled message to the business number.' },
  { title: 'Search and filters', why: 'Lists get long quickly. Let people find one thing.', has: /type=["']search|filterText|searchQuery|setSearch/i, prompt: 'Add search and filters to the main list, with a helpful empty state.' },
  { title: 'Search-engine details', why: 'Titles, descriptions and sharing pictures for every page.', has: /og:title|application\/ld\+json/i, prompt: 'Add a page title, description, social sharing tags and structured data.' },
  { title: 'Privacy and terms pages', why: 'Needed before taking details or money from anyone.', has: /privacy[-_ ]?policy|\/privacy|PrivacyPage/i, prompt: 'Add plain-language privacy policy and terms pages, linked in the footer.' },
  { title: 'Questions and answers', why: 'Answer what people ask before they have to ask.', has: /\bfaq\b|frequently asked/i, prompt: 'Add a short FAQ section with the questions a new visitor would really ask.' },
  { title: 'Phone layout check', why: 'Most visitors are on a phone.', has: /(?!)/, prompt: 'Check every screen at 390px wide and fix anything that overflows, overlaps or is hard to tap.' },
];

// Best-effort "don't suggest what's already applied" heuristic — compares
// primary hue only (cheap, close enough; app-theme.ts has no paletteId to
// compare against exactly since a saved theme is stored as literal token
// values, not a palette id).
function primaryHue(channels: string | undefined): number | null {
  const m = (channels ?? '').trim().match(/^([\d.]+)/);
  return m ? parseFloat(m[1]) : null;
}

function rollOptions(seedPrompt: string, currentPrimary: string | undefined): Palette[] {
  let options: Palette[];
  try { options = pickPaletteOptions(seedPrompt, BATCH_SIZE); } catch { return []; }
  const currentHue = primaryHue(currentPrimary);
  if (currentHue === null) return options;
  const filtered = options.filter(pal => {
    const hue = primaryHue(pal.tokens.primary);
    return hue === null || Math.abs(hue - currentHue) > 8;
  });
  if (filtered.length >= options.length) return options;
  try {
    const extra = pickPaletteOptions(seedPrompt, BATCH_SIZE - filtered.length);
    for (const pal of extra) {
      if (filtered.length >= BATCH_SIZE) break;
      if (!filtered.some(p => p.id === pal.id)) filtered.push(pal);
    }
  } catch { /* keep what we have */ }
  return filtered.length > 0 ? filtered : options;
}

export function SuggestionsPanel({ onSwitchToChat }: { onSwitchToChat?: () => void } = {}) {
  const { files, initialPrompt, messages } = useEditorStore();

  const indexCssFile = files['src/index.css'] as { content?: string } | undefined;
  const hasApp = Object.keys(files).length >= 2 && indexCssFile !== undefined;
  const current = useMemo(() => parseAppTheme(indexCssFile?.content ?? ''), [indexCssFile?.content]);

  const seedPrompt = initialPrompt || messages.find(m => m.role === 'user')?.content || '';

  const [options, setOptions] = useState<Palette[]>(() => rollOptions(seedPrompt, current.tokens.primary));
  const [saving, setSaving] = useState<string | null>(null);
  const [savedFlash, setSavedFlash] = useState<string | null>(null);

  // Switching away from this tab unmounts it (RightPanel's render switch is a
  // straight conditional) — snap the live preview back to the saved theme so
  // an uncommitted hover-preview never stays stuck on another tab. Read the
  // LATEST saved theme via a ref, not the `current` captured when this effect
  // was set up — otherwise a "Keep" click during the panel's lifetime (which
  // changes what "saved" means) would be invisible to this cleanup, and
  // switching tabs right after Keep would wrongly revert the live preview
  // back to whatever was saved when the panel first mounted.
  const currentRef = useRef(current);
  useEffect(() => { currentRef.current = current; }, [current]);
  useEffect(() => {
    return () => { previewTheme(currentRef.current); };
  }, []);

  const code = useMemo(() => Object.values(files).map(f => (f as { content?: string }).content ?? '').join('\n'), [files]);
  const ideas = useMemo(() => IDEAS.filter(i => !i.has.test(code)).slice(0, 6), [code]);
  // Fills the chat box without sending, so the person sees the cost and presses send themselves.
  const ask = (prompt: string) => {
    onSwitchToChat?.();
    setTimeout(() => window.dispatchEvent(new CustomEvent('wyber-fill-input', { detail: prompt })), 60);
  };

  const shuffle = () => setOptions(rollOptions(seedPrompt, current.tokens.primary));

  const keep = async (pal: Palette) => {
    if (!hasApp || saving) return;
    setSaving(pal.id);
    try {
      const saved = await applyThemeToProject(paletteToTheme(pal));
      if (saved) {
        setSavedFlash(pal.id);
        setTimeout(() => setSavedFlash(prev => (prev === pal.id ? null : prev)), 1600);
      }
    } finally {
      setSaving(null);
    }
  };

  if (!hasApp) {
    return (
      <EmptyState
        icon={<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d="M12 2l1.8 5.5L19 9l-5.2 1.5L12 16l-1.8-5.5L5 9l5.2-1.5z"/></svg>}
        title="Suggestions appear once you've built something"
        hint="Build something first — then browse ambient palette ideas here, free."
      />
    );
  }

  return (
    <div style={{ flex: 1, overflowY: 'auto', padding: '10px 12px', display: 'flex', flexDirection: 'column', gap: 12 }}>
      <MicroLabel>Add next</MicroLabel>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {ideas.map(i => (
          <button key={i.title} type="button" className="idea" onClick={() => ask(i.prompt)}>
            <b>{i.title}</b><small>{i.why}</small><span>Draft →</span>
          </button>
        ))}
      </div>

      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 8 }}>
        <MicroLabel>Try a new look · hover to preview</MicroLabel>
        <MicroLabel color="var(--brand-accent)">0 credits</MicroLabel>
      </div>
      <div className="pal-grid">
        {options.map(pal => (
          <PaletteCard key={pal.id} pal={pal} disabled={!!saving} state={saving === pal.id ? 'busy' : savedFlash === pal.id ? 'done' : 'idle'}
            onPick={() => keep(pal)} onHover={() => previewTheme(paletteToTheme(pal))} onLeave={() => previewTheme(current)} />
        ))}
      </div>

      <button
        onClick={shuffle}
        disabled={!!saving}
        style={{ fontSize: 12, fontWeight: 600, padding: '7px 10px', borderRadius: 8, border: '1px solid var(--ide-border)', background: 'transparent', color: 'var(--ide-text2)', cursor: saving ? 'wait' : 'pointer', fontFamily: 'inherit' }}
      >
        ↻ Shuffle
      </button>
      <MicroLabel style={{ textAlign: 'center', textTransform: 'none', letterSpacing: '0.02em' }}>
        Hover previews a look · click it to keep it
      </MicroLabel>
    </div>
  );
}
