'use client';
import '@/styles/refresh.css';
import { RfFooter } from '@/components/refresh/RfFooter';
import { ACTIVE_SKIN } from '@/ui/skin';
import { DEFAULT_LOCALE, type Locale } from '@/lib/i18n/locales';

// The site footer of the refreshed site: closing call to action, link columns and the wordmark that rises on scroll.
// `locale` only matters on the locale-routed pages (about/build/use-cases/vs); every other caller gets the default.
export function Footer({ locale = DEFAULT_LOCALE }: { locale?: Locale } = {}) {
  return (
    <div className="rf" data-follow data-skin={ACTIVE_SKIN} style={{ display: 'contents' }}>
      <RfFooter locale={locale} />
    </div>
  );
}
