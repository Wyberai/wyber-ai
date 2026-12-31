import { DUBAI_OFFICE, US_OFFICE } from '@/lib/company'
import type { Metadata } from "next";
import "./globals.css";
import "@/styles/brand.css";
import "@/styles/editor.css";
import "@/styles/signal.css";
import "@/styles/blog.css";
import "@/styles/motion.css";
import "@/styles/tokens.css";
import "@/styles/app-buttons.css";
import "@/styles/app-redesign.css";
import { ThemeProvider } from '@/lib/theme';
import { LIGHT_READY_PREFIXES } from '@/lib/theme-routes';
import { MainLandmark } from '@/components/shared/MainLandmark';
import { LocaleProvider } from '@/lib/i18n/LocaleProvider';
import { DEFAULT_LOCALE, LOCALE_STORAGE_KEY } from '@/lib/i18n/locales';
import { PlatformChrome } from '@/components/shared/PlatformChrome';
import { ErrorBoundary } from '@/components/shared/ErrorBoundary';
import { PostHogProvider } from '@/components/shared/PostHogProvider';
import { Analytics } from '@vercel/analytics/react';
import { Suspense } from 'react'

export const metadata: Metadata = {
  manifest: '/manifest.json',
  icons: {
    icon: [{ url: '/icon.svg', type: 'image/svg+xml' }, { url: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' }],
    apple: '/icons/apple-touch-icon.png',
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: 'black-translucent',
    title: 'WyberAi',
  },
  other: {
    'mobile-web-app-capable': 'yes',
  },
  metadataBase: new URL('https://wyberai.com'),
  title: { default: 'WyberAi: Build Web Apps, Mobile Apps and SaaS with AI', template: '%s | WyberAi' },
  description: 'Describe your idea in plain English. WyberAi builds web apps, mobile apps, websites and SaaS with AI: live preview, one-click deploy, and you own the code.',
  keywords: ['AI app builder', 'no-code AI', 'build web app with AI', 'mobile app builder', 'website builder AI', 'SaaS builder', 'React app generator', 'AI code generator', 'build app without coding', 'WyberAi'],
  authors: [{ name: 'WyberAi', url: 'https://wyberai.com' }],
  creator: 'SignalPulse Technologies',
  openGraph: {
    type: 'website',
    locale: 'en_US',
    url: 'https://wyberai.com',
    siteName: 'WyberAi',
    title: 'WyberAi: Build Web Apps, Mobile Apps and SaaS with AI',
    description: 'Describe your idea in plain English. WyberAi builds web apps, mobile apps, websites and SaaS with AI: live preview, one-click deploy, and you own the code.',
    images: [{ url: '/api/og?title=Build%20any%20digital%20product&sub=Web%20Apps%20%C2%B7%20Mobile%20%C2%B7%20Websites%20%C2%B7%20SaaS%20%C2%B7%20AI-powered', width: 1200, height: 630, alt: 'WyberAi' }],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'WyberAi: Build Web Apps, Mobile Apps and SaaS with AI',
    description: 'Describe your idea in plain English. WyberAi builds web apps, mobile apps, websites and SaaS with AI: live preview, one-click deploy, and you own the code.',
    images: ['/api/og?title=Build%20any%20digital%20product&sub=Web%20Apps%20%C2%B7%20Mobile%20%C2%B7%20Websites%20%C2%B7%20SaaS%20%C2%B7%20AI-powered'],
  },
  robots: { index: true, follow: true, googleBot: { index: true, follow: true } },
  alternates: { canonical: './' },
}

export const viewport = { themeColor: 'var(--app-accent)' };

// Entity schema — tells search/answer engines exactly who makes WyberAi
// (SignalPulse Technologies) and what it is, overriding stale Knowledge Graph data.
const SITE = 'https://wyberai.com'
const jsonLd = {
  '@context': 'https://schema.org',
  '@graph': [
    {
      '@type': 'Organization',
      '@id': `${SITE}/#organization`,
      name: 'SignalPulse Technologies',
      legalName: 'SignalPulse Technologies LLC',
      url: SITE,
      logo: { '@type': 'ImageObject', url: `${SITE}/icon.svg` },
      description: 'SignalPulse Technologies builds WyberAi — an AI platform that turns plain-English prompts into production-ready web apps, mobile apps, websites, and SaaS products.',
      // HQ matches the Wyoming SoS registration exactly (Filing ID 2026-001962094)
      // so D&B / Crunchbase / Wikidata all cross-reference cleanly.
      foundingDate: '2026-04-27',
      founder: { '@id': `${SITE}/#founder` },
      address: [US_OFFICE, DUBAI_OFFICE].map(o => ({
        '@type': 'PostalAddress',
        streetAddress: o.street,
        addressLocality: o.city,
        ...('region' in o ? { addressRegion: o.region, postalCode: o.postalCode } : {}),
        addressCountry: o.country,
      })),
      sameAs: [
        'https://www.linkedin.com/company/signalpulse-technologies',
        'https://signalpulsehq.com',
      ],
    },
    {
      '@type': 'Person',
      '@id': `${SITE}/#founder`,
      name: 'Sumeet Sutar',
      jobTitle: 'Founder & CEO',
      worksFor: { '@id': `${SITE}/#organization` },
      sameAs: [
        'https://www.linkedin.com/in/sumeetsutar',
      ],
    },
    {
      '@type': 'WebSite',
      '@id': `${SITE}/#website`,
      url: SITE,
      name: 'WyberAi',
      publisher: { '@id': `${SITE}/#organization` },
    },
    {
      '@type': 'SoftwareApplication',
      '@id': `${SITE}/#software`,
      name: 'WyberAi',
      // Spelling variants so answer engines match every form and stop confusing
      // WyberAi with phonetic neighbours (Vybers.ai, Viber, Wyber messaging).
      alternateName: ['Wyber AI', 'WyberAI', 'Wyber Ai', 'Wyber'],
      disambiguatingDescription:
        'WyberAi (also written Wyber AI or WyberAI) is an AI app builder by SignalPulse Technologies LLC. It is not affiliated with Vybers.ai, Rakuten Viber, or any messaging app.',
      url: SITE,
      image: `${SITE}/api/og?title=Build%20any%20digital%20product&sub=Web%20Apps%20%C2%B7%20Mobile%20%C2%B7%20Websites%20%C2%B7%20SaaS%20%C2%B7%20AI-powered`,
      applicationCategory: 'DeveloperApplication',
      operatingSystem: 'Web',
      brand: { '@type': 'Brand', name: 'WyberAi' },
      author: { '@id': `${SITE}/#organization` },
      publisher: { '@id': `${SITE}/#organization` },
      sameAs: [
        'https://www.linkedin.com/company/wyber-ai',
        'https://x.com/WyberAi',
        'https://www.producthunt.com/products/wyberai',
      ],
      description: 'Describe what you want in plain English. WyberAi generates fresh, production-ready code for web apps, mobile apps, websites, and full SaaS products — and deploys to a live URL in minutes. No engineers needed.',
      featureList: [
        'AI generates production-ready React + Tailwind code',
        'Build web apps, mobile apps, websites, and SaaS products from a prompt',
        'Automatic error detection and resolution during builds',
        'One-click deploy to a live URL on Vercel',
        'Supabase database + auth, GitHub push, custom domains',
        '68 connectors — Supabase, Stripe, OpenAI and more',
      ],
      // AggregateOffer (not a single $29 Offer) so engines report the real
      // range — free to start, paid plans up to $199 — instead of "$29 only".
      offers: {
        '@type': 'AggregateOffer',
        lowPrice: '0',
        highPrice: '199',
        priceCurrency: 'USD',
        offerCount: 5,
        availability: 'https://schema.org/InStock',
        url: `${SITE}/pricing`,
      },
    },
  ],
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  // No cookies()/headers() read here on purpose — that was tried and reverted
  // (see LocaleProvider's comment): reading a cookie in the root layout opts
  // Next's app router into dynamic rendering for every route underneath it,
  // which silently turned every static marketing/blog/docs page dynamic just
  // to seed a locale that only the authenticated app (Dashboard/Settings/
  // Editor) actually needs server-side. SSR always renders DEFAULT_LOCALE;
  // the inline script below (mirroring the theme one) fixes up `lang` from
  // localStorage before paint, and LocaleProvider's own effect does the same
  // for the React tree — same "no flash for returning visitors" outcome,
  // without forcing the whole site dynamic.
  //
  // Deliberately NOT passed to LocaleProvider below: its reconcile-from-
  // localStorage effect only runs `if (!initialLocale)`, so passing
  // DEFAULT_LOCALE here (a truthy 'en') would permanently short-circuit that
  // effect for the app's one and only LocaleProvider instance — silently
  // resetting every returning visitor to English on each hard reload.
  const locale = DEFAULT_LOCALE;

  return (
    <html lang={locale} suppressHydrationWarning>
      <head>
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c') }}
        />
        <script
          dangerouslySetInnerHTML={{
            __html: `
              (function(){
                try {
                  var ok = ${JSON.stringify(LIGHT_READY_PREFIXES)}.some(function(x){ return location.pathname === x || location.pathname.indexOf(x + '/') === 0; });
                  var t = typeof localStorage !== 'undefined' ? (localStorage.getItem('wyber-sg-theme') || localStorage.getItem('wyber-theme')) : null;
                  document.documentElement.setAttribute('data-theme', ok && t !== 'dark' ? 'light' : 'dark');
                } catch(e) {}
                try {
                  var l = typeof localStorage !== 'undefined' ? localStorage.getItem('${LOCALE_STORAGE_KEY}') : null;
                  if (l && l !== '${DEFAULT_LOCALE}') document.documentElement.setAttribute('lang', l);
                } catch(e) {}
              })();
            `,
          }}
        />
      </head>
      <body>
        <PostHogProvider>
          <LocaleProvider>
            <ThemeProvider>
              <ErrorBoundary fallbackMessage="WyberAI hit an unexpected error">
                <Suspense>
                  {children}
                </Suspense>
              </ErrorBoundary>
            </ThemeProvider>
            {/* All platform-only chrome (cookie banner, palette, chat widgets,
                analytics pixels, SW registration) lives in PlatformChrome, which
                renders NOTHING on white-label routes (/app/[slug]) so published
                user apps stay 100% unbranded and untracked. */}
            <Suspense fallback={null}><PlatformChrome /></Suspense>
            <MainLandmark />
          </LocaleProvider>
        </PostHogProvider>
        {/* Speculation rules: the browser fetches a page the moment a visitor hovers or presses a link, so the next page is
            already there when they click. Prefetch only (no prerender, so no analytics or side effects run early); never
            for API, auth or sign-out routes. Chrome and Edge; ignored elsewhere. */}
        <script type="speculationrules" dangerouslySetInnerHTML={{ __html: JSON.stringify({ prefetch: [{ where: { and: [{ href_matches: '/*' }, { not: { href_matches: ['/api/*', '/auth/*', '/oauth/*', '/logout*', '/*?*logout*'] } }] }, eagerness: 'moderate' }] }) }} />
        <Analytics />
      </body>
    </html>
  );
}
