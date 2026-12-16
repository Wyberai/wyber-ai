'use client';
import '@/styles/refresh.css';
import { RfNav } from '@/components/refresh/RfNav';
import { ACTIVE_SKIN } from '@/ui/skin';
import { useTheme } from '@/lib/theme';
import type { Locale } from '@/lib/i18n/locales';

interface Props { user?: { email?: string } | null; locale?: Locale; }

// The site navbar of the refreshed site (src/components/refresh/RfNav.tsx): a Build menu that is a native popover anchored
// by CSS, one ink pill, and a sticky bar that gains its background as you scroll. Pages that use this component are
// dark-only, so the Refresh tokens are pinned to dark here and the theme switch is hidden. display:contents keeps the bar
// sticky against the page, not against a wrapper. The previous bar is in git history (581cde8).
export function Navbar(_props: Props) {
  const { canSwitch } = useTheme();
  return (
    <div className="rf" data-follow data-skin={ACTIVE_SKIN} style={{ display: 'contents' }}>
      <RfNav compact themeToggle={canSwitch} />
    </div>
  );
}
