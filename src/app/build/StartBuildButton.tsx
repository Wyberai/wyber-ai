'use client';
import { track } from '@/lib/track';
import { createClient } from '@/lib/supabase/client';

// The conversion edge of every /build page: instead of dumping visitors on a
// generic signup, stash this niche's starter prompt via the SAME localStorage
// contract the homepage hero uses (wyber-pending-prompt / wyber-pending-type,
// consumed by DashboardClient on mount) — so signup completes straight into
// their first build of exactly the app the page promised.
export function StartBuildButton({
  prompt,
  target,
  slug,
  label,
  color = 'var(--app-accent)',
  variant = 'solid',
  projectLabel,
  knowSignedIn = false,
}: {
  prompt: string;
  target: 'web' | 'mobile';
  slug: string;
  label: string;
  color?: string;
  variant?: 'solid' | 'compact';
  /** Opt-in: when set (e.g. "Ecommerce Dashboard"), DashboardClient names the
   * first project "{signed-in user's name}'s {projectLabel}" instead of the
   * default prompt-slice name. Omit for the standard, unpersonalized flow. */
  projectLabel?: string;
  /** Send someone already signed in to their dashboard, where the build starts, and not to the sign-up form. */
  knowSignedIn?: boolean;
}) {
  const onClick = async () => {
    try {
      localStorage.setItem('wyber-pending-prompt', prompt.slice(0, 2000));
      localStorage.setItem('wyber-pending-type', target === 'mobile' ? 'mobile' : 'app');
      if (projectLabel) localStorage.setItem('wyber-pending-project-label', projectLabel);
    } catch { /* private mode */ }
    track('build_page_cta_clicked', { slug, target });
    const signedIn = knowSignedIn && !!(await createClient().auth.getSession().then(r => r.data.session, () => null));
    window.location.href = signedIn ? '/dashboard' : '/signup';
  };
  return (
    <button
      onClick={onClick}
      style={{
        display: 'inline-block',
        padding: variant === 'compact' ? '11px 24px' : '13px 28px',
        borderRadius: 10,
        background: color,
        color: 'var(--app-on-solid)',
        fontSize: variant === 'compact' ? 14 : 15,
        fontWeight: 700,
        border: 'none',
        cursor: 'pointer',
        fontFamily: 'inherit',
      }}
    >
      {label}
    </button>
  );
}
