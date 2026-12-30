import { DUBAI_OFFICE, US_OFFICE } from '@/lib/company'
import type { Metadata } from 'next';
import { RefreshFrame } from '@/components/refresh/RefreshFrame';
import { ScrollWords } from '@/components/refresh/ScrollWords';
import { localeAlternates } from '@/lib/i18n/hreflang';

export const metadata: Metadata = {
  title: 'About WyberAi: who builds it and why',
  description: 'WyberAi is built by SignalPulse Technologies, a small team making tools that help founders and businesses ship real software faster.',
  alternates: { canonical: 'https://wyberai.com/about', languages: localeAlternates('/about') },
};

const PRODUCTS = [
  { name: 'WyberAi', desc: 'AI-powered app builder. Turn ideas into live apps.', url: 'https://wyberai.com', icon: '⚡' },
  { name: 'Recon Signal', desc: 'Executive intelligence platform for B2B leaders.', url: 'https://reconsignal.com', icon: '◎' },
  { name: 'Setu Agents', desc: 'AI agents for business automation.', url: 'https://setuagents.com', icon: '◈' },
  { name: 'Continuum API', desc: 'Email validation and enrichment API.', url: 'https://continuumapi.com', icon: '⬡' },
];

export default function AboutPage() {
  return (
    <RefreshFrame footerCta={false}>
      <section className="rf-page-hero rf-wrap">
        <span className="rf-eyebrow">About</span>
        <h1 className="rf-page-h1"><span>We build tools that help</span> <span><em>founders ship faster.</em></span></h1>
        <p className="rf-page-lede">WyberAi is a product of SignalPulse Technologies — a focused software company building AI-powered tools for founders, marketers, and developers.</p>
      </section>

      <section className="rf-quote" aria-label="Our mission">
        <div className="rf-wrap">
          <span className="rf-eyebrow">Our mission</span>
          <ScrollWords as="blockquote" text="The best ideas never get built because technical barriers get in the way. We are removing those barriers — one product at a time." />
          <cite>— Sumeet Sutar, Founder · SignalPulse Technologies</cite>
        </div>
      </section>

      <section className="rf-section rf-wrap">
        <div className="rf-person">
          <img src="/sumeet-sutar.jpg" alt="Sumeet Sutar, Founder & CEO of Signalpulse Technologies" />
          <div>
            <h3>Sumeet Sutar</h3>
            <p className="rf-role">Founder &amp; CEO, SignalPulse Technologies</p>
            <p>9 years in B2B marketing across Cybersecurity, Cloud Infrastructure, and SaaS. Previously at Dell Technologies, Happiest Minds, and Netenrich. Building the SignalPulse product family from Bengaluru, India.</p>
          </div>
        </div>
      </section>

      <section className="rf-section rf-wrap" style={{ paddingTop: 0 }} aria-labelledby="fam-h">
        <p className="rf-eyebrow">SignalPulse product family</p>
        <h2 id="fam-h" className="rf-sec-h">Four products, one company.</h2>
        <div className="rf-family">
          {PRODUCTS.map(p => (
            <a key={p.name} href={p.url} target="_blank" rel="noreferrer" className="rf-fcard">
              <span className="rf-ext" aria-hidden="true"><svg viewBox="0 0 16 16"><path d="M4 12L12 4M6 4h6v6" /></svg></span>
              <span className="rf-glyph" aria-hidden="true">{p.icon}</span>
              <span><h3>{p.name}</h3><p>{p.desc}</p></span>
            </a>
          ))}
        </div>
      </section>

      <section className="rf-section rf-wrap" style={{ paddingTop: 0 }} aria-labelledby="touch-h">
        <p className="rf-eyebrow">Get in touch</p>
        <h2 id="touch-h" className="rf-sec-h" style={{ maxWidth: '16ch' }}>Questions, feedback, partnerships — we read every email.</h2>
        <a className="rf-mail" href="mailto:hello@wyberai.com">hello@wyberai.com</a>
        <p className="rf-small">SignalPulse Technologies · Wyoming, USA · <a href="https://signalpulsehq.com" target="_blank" rel="noreferrer">signalpulsehq.com</a></p>
        <p className="rf-small">{US_OFFICE.line}<br />Dubai office: {DUBAI_OFFICE.company}, {DUBAI_OFFICE.line}</p>
      </section>
    </RefreshFrame>
  );
}
