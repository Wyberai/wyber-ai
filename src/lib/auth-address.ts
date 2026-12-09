// Where the links in a customer's sign-up emails lead. A new Supabase project points them at http://localhost:3000, so a
// real person who pressed "Confirm email" landed on a dead page (seen on 8 Dec 2026, signing up before publishing).
// Before an app is published they go to a plain "your email is confirmed" page; once published, to the app.

export const CONFIRMED_PAGE = 'https://wyberai.com/email-confirmed'

// An address nobody chose: Supabase's starting value, or one we put there. Anything else is the owner's own and stays.
const UNCHOSEN = /^(https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?\/?|https:\/\/wyberai\.com\/(email-confirmed|app\/[^?#]*))$/i

export type AuthConfig = { site_url?: string | null; uri_allow_list?: string | null }

/** The settings to save. `liveUrl` is null while the app is not published. Existing allowed addresses are never dropped. */
export function authAddressChange(current: AuthConfig, liveUrl: string | null): { siteUrl: string; allowList: string[] } {
  const site = (current.site_url ?? '').trim()
  const unchosen = !site || UNCHOSEN.test(site)
  const live = liveUrl?.replace(/\/+$/, '') || null
  // Connecting before publishing must not move people away from an app that is already live.
  const keep = !unchosen || (!live && /^https:\/\/wyberai\.com\/app\//i.test(site))
  const siteUrl = keep ? site : live ?? CONFIRMED_PAGE
  const had = (current.uri_allow_list ?? '').split(',').map(s => s.trim()).filter(Boolean)
  const added = live ? [live, `${live}/**`] : [CONFIRMED_PAGE]
  return { siteUrl, allowList: [...new Set([...had, ...added])] }
}
