import React from 'react';

interface WyberLogoProps {
  markSize?: number;
  showWordmark?: boolean;
  wordmarkSize?: number;
  /** "onDark" (default) is near-white text for the app's dark surfaces.
   * "onLight" darkens "Wyber" for pages with a white/light card — e.g. the
   * OAuth consent screen — where near-white text was invisible. */
  theme?: 'onDark' | 'onLight' | 'auto';
}

export function WyberLogo({ markSize = 26, showWordmark = true, wordmarkSize = 15, theme = 'onDark' }: WyberLogoProps) {
  // "auto" is for Signal pages: the colours come from the page's own theme tokens, so the wordmark follows the light
  // and dark switch in CSS with no script, and cannot be white on a light page (it was, in the footer, on 2026-11-18).
  if (theme === 'auto') {
    return (
      <div style={{ display: 'flex', alignItems: 'center', gap: Math.round(markSize * 0.3) }}>
        <svg width={markSize} height={markSize} viewBox="0 0 32 32" fill="none" aria-hidden="true">
          <rect width="32" height="32" rx="8" fill="var(--app-accent)"/>
          <path d="M20 7L11 16L20 25" stroke="white" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round"/>
          <path d="M23 11L28 16L23 21" stroke="white" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" opacity="0.4"/>
        </svg>
        {showWordmark && (
          <span style={{ fontFamily: "'General Sans', var(--font-display)", fontWeight: 600, fontSize: Math.round(markSize * 1.05), letterSpacing: '-0.04em', lineHeight: 1 }}>
            <span style={{ color: 'var(--sg-ink, var(--app-text))' }}>Wyber</span><span style={{ color: 'var(--sg-hot, var(--app-accent))' }}>Ai</span>
          </span>
        )}
      </div>
    );
  }
  const wordColor = theme === 'onLight' ? '#0B1627' : 'var(--app-text)';
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: Math.round(markSize * 0.3) }}>
      <svg width={markSize} height={markSize} viewBox="0 0 32 32" fill="none" aria-hidden="true">
        <rect width="32" height="32" rx="8" fill="var(--app-accent)"/>
        <path d="M20 7L11 16L20 25" stroke="white" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round"/>
        <path d="M23 11L28 16L23 21" stroke="white" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" opacity="0.4"/>
      </svg>
      {showWordmark && (
        <span style={{ fontFamily: "'General Sans', var(--font-display)", fontWeight: 600, fontSize: Math.round(markSize * 1.05), letterSpacing: '-0.04em', lineHeight: 1 }}>
          <span style={{ color: wordColor }}>Wyber</span><span style={{ color: theme === 'onLight' ? '#0369a1' : 'var(--app-accent)' }}>Ai</span>
        </span>
      )}
    </div>
  );
}
