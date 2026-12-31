import '@/styles/refresh-extras.css';
import './careers.css';
import type { Metadata } from 'next';
import { RefreshFrame } from '@/components/refresh/RefreshFrame';
import { ApplyForm } from './ApplyForm';

export const metadata: Metadata = {
  title: 'Careers at WyberAi: AI Adoption Manager, West Ahmedabad',
  description: 'AI Adoption Manager at WyberAi, West Ahmedabad: a contract technical sales role for graduates who know AI tools and local business. ₹15,000 a month plus commission per deal closed.',
  alternates: { canonical: 'https://wyberai.com/careers' },
};

const TERMS = [
  { k: 'Pay', v: '₹15,000', note: 'a month, plus commission per deal closed' },
  { k: 'Job type', v: 'Contract', note: 'a contractual position' },
  { k: 'Location', v: 'West Ahmedabad', note: 'Gujarat' },
  { k: 'Qualification', v: 'Degree', note: "a bachelor's degree is the minimum" },
  { k: 'Function', v: 'Sales', note: 'technical sales and AI adoption' },
  { k: 'Languages', v: '3', note: 'Gujarati or Rajasthani, plus Hindi and English' },
];

const BLOCKS = [
  { eyebrow: 'The role', h: 'What you will do', items: [
    "Understand a client's business and write down what they need",
    'Prepare product demonstrations using AI tools',
    'Explain features, data, integrations and security in plain language',
    'Prepare scope notes and proposals, and follow them through to a decision',
    'Support clients as they start using the product',
    'Keep an accurate record of every lead and its next step',
  ] },
  { eyebrow: 'Minimum requirements', h: 'What you need', items: [
    "A bachelor's degree",
    'Working familiarity with AI tools such as ChatGPT, Claude or Gemini',
    'Knowledge of local businesses, markets and trades in your area',
    'Gujarati or Rajasthani, plus Hindi and English',
    'Living in West Ahmedabad, or ready to move there',
    'Clear written communication',
    'Your own laptop and a reliable internet connection',
  ] },
  { eyebrow: 'Preferred', h: 'Good to have', items: [
    'A degree in engineering, computer applications or IT (B.E., B.Tech, BCA, MCA, BSc IT)',
    'Experience in software, IT services or business-to-business sales',
    'Family or work background in a local trade or industry',
    'Familiarity with spreadsheets and CRM software',
  ] },
  { eyebrow: 'Selection', h: 'How it works', items: [
    'Fill in the form below and attach your CV',
    'We read every application',
    'We contact shortlisted applicants for a conversation',
    'We never ask applicants to pay any fee or deposit',
  ] },
];

export default function CareersPage() {
  return (
    <RefreshFrame footerCta={false}>
      <div className="rf-careers">
        <section className="rf-careers-hero rf-wrap">
          <div>
            <span className="rf-eyebrow">Careers · Technical sales · West Ahmedabad</span>
            <h1 className="rf-page-h1"><span>AI Adoption</span> <span><em>Manager.</em></span></h1>
            <p className="rf-page-lede">Help businesses put AI to work. A technical sales role in West Ahmedabad for graduates who know their way around AI tools and understand local business.</p>
            <p className="rf-page-lede">Our best performers may be considered for a move to the UAE in 2027, subject to visa approval.</p>
            <p className="rf-page-lede" lang="gu">ગ્રેજ્યુએટ છો, AI ટૂલ્સ જાણો છો અને ગુજરાતી બોલો છો? અમારી સાથે જોડાઓ.</p>
            <p className="rf-page-lede" lang="raj">ग्रेजुएट हो, AI टूल्स जाणो हो अर राजस्थानी बोलो हो? म्हारै सागै जुड़ो।</p>
            <p style={{ marginTop: 28 }}><a className="rf-btn" href="#apply">Apply now</a></p>
          </div>
          <div className="rf-plans" aria-label="Role at a glance">
            {TERMS.map(t => (
              <div key={t.k} className="rf-plan">
                <h3>{t.k}</h3>
                <p className="rf-plan-price">{t.v}</p>
                <p className="rf-plan-cr">{t.note}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="rf-careers-block rf-wrap" aria-label="Role details">
          <div className="rf-bento">
            {BLOCKS.map(b => (
              <div key={b.h} className="rf-tile" style={{ gridColumn: 'span 3', gridTemplateColumns: '1fr', alignContent: 'start' }}>
                <div>
                  <span className="rf-eyebrow">{b.eyebrow}</span>
                  <h3>{b.h}</h3>
                  <ul style={{ marginTop: 18, paddingLeft: 18, display: 'grid', gap: 10, color: 'var(--rf-ink2)' }}>
                    {b.items.map(i => <li key={i}>{i}</li>)}
                  </ul>
                </div>
              </div>
            ))}
          </div>
        </section>

        <section id="apply" className="rf-careers-block rf-wrap" aria-labelledby="apply-h">
          <div className="rf-careers-head">
            <p className="rf-eyebrow">Apply</p>
            <h2 id="apply-h" className="rf-sec-h" style={{ fontSize: 'clamp(32px, 4vw, 56px)' }}>Your application.</h2>
          </div>
          <ApplyForm />
        </section>
      </div>
    </RefreshFrame>
  );
}
