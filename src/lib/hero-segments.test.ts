import { describe, it, expect } from 'vitest';
import { resolveHeroSegment, HERO_SEGMENT_STRINGS } from './hero-segments';
import { PLAN_FACTS } from './plans';

describe('resolveHeroSegment', () => {
  it('returns null for untagged organic/direct traffic (default hero untouched)', () => {
    expect(resolveHeroSegment({})).toBeNull();
    expect(resolveHeroSegment({ utmSource: null, utmCampaign: null, referer: null })).toBeNull();
    expect(resolveHeroSegment({ referer: 'https://www.google.com/search?q=app+builder' })).toBeNull();
    expect(resolveHeroSegment({ utmSource: 'badge-featured', utmCampaign: 'badge-wyberai' })).toBeNull();
  });

  it('maps the made-with badge on published apps to the badge segment (exact source only)', () => {
    // app/[slug]/page.tsx: utm_source=made-with-badge, utm_campaign=<app slug>
    expect(resolveHeroSegment({ utmSource: 'made-with-badge', utmCampaign: 'my-app' })).toBe('badge');
    expect(resolveHeroSegment({ utmSource: 'Made-With-Badge' })).toBe('badge');
    // Anything merely containing "badge" stays default
    expect(resolveHeroSegment({ utmSource: 'some-badge' })).toBeNull();
  });

  it('maps the live security funnel utms to the security segment', () => {
    // The RLS-scanner lifecycle emails (lib/email/index.ts)
    expect(resolveHeroSegment({ utmSource: 'scanner_email', utmCampaign: 'rls-scan' })).toBe('security');
    // The /tools scanner CTA (app/tools/ToolsClient.tsx)
    expect(resolveHeroSegment({ utmSource: 'tools', utmCampaign: 'scanner' })).toBe('security');
    expect(resolveHeroSegment({ utmCampaign: 'security-parity' })).toBe('security');
  });

  it('maps Reddit/HN referrals to the security segment', () => {
    expect(resolveHeroSegment({ referer: 'https://www.reddit.com/r/vibecoding/' })).toBe('security');
    expect(resolveHeroSegment({ referer: 'https://news.ycombinator.com/item?id=1' })).toBe('security');
    expect(resolveHeroSegment({ utmSource: 'reddit' })).toBe('security');
  });

  it('maps devshop/agency outreach tags to the devshop segment, beating security hints', () => {
    expect(resolveHeroSegment({ utmCampaign: 'devshop' })).toBe('devshop');
    expect(resolveHeroSegment({ utmSource: 'devshop-outreach' })).toBe('devshop');
    expect(resolveHeroSegment({ utmCampaign: 'agency-q3' })).toBe('devshop');
    // Deliberately-tagged outreach wins over an incidental reddit referer
    expect(
      resolveHeroSegment({ utmCampaign: 'devshop', referer: 'https://www.reddit.com/' }),
    ).toBe('devshop');
  });

  it('maps the UAE product ad campaign to the uae segment, and nothing else does', () => {
    expect(resolveHeroSegment({ utmSource: 'meta', utmCampaign: 'uae-product-test' })).toBe('uae');
    expect(resolveHeroSegment({ utmCampaign: 'UAE-Product-Test' })).toBe('uae');
    expect(resolveHeroSegment({ utmCampaign: 'uae-consult-test' })).toBeNull(); // the call ads go to /uae-consult, not the hero
    expect(resolveHeroSegment({ utmSource: 'meta' })).toBeNull();
  });

  it('the uae hero never promises a free build, and makes no claim the product cannot keep', () => {
    const t = JSON.stringify(HERO_SEGMENT_STRINGS.uae);
    expect(t).toContain('30 free credits to try it');
    expect(t).toContain('$' + PLAN_FACTS.starter.monthlyPrice + ' a month'); // the price in the hero is the real Starter price
    expect(PLAN_FACTS.free.credits).toBe(30);
    expect(t).not.toMatch(/free (build|app)|build (it )?for free|build it free|minutes|seconds|guarantee|24\/7|earn|income|revenue|registered in|based in|headquarter|emergent|lovable|replit|bolt\b|AED|Arabic|dirham/i);
  });

  it('is case-insensitive on utm values', () => {
    expect(resolveHeroSegment({ utmSource: 'Scanner_Email' })).toBe('security');
    expect(resolveHeroSegment({ utmCampaign: 'DevShop' })).toBe('devshop');
  });

  it('every segment only overrides hero-scope fields', () => {
    const heroFields = new Set(['eyebrowMain', 'heroLine1', 'heroLine2', 'heroLead', 'heroPlaceholder']);
    for (const overrides of Object.values(HERO_SEGMENT_STRINGS)) {
      for (const key of Object.keys(overrides)) expect(heroFields.has(key)).toBe(true);
    }
  });
});
