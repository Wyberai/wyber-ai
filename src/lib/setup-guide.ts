// What is left before real people can use an app's sign-in, said the way a friend would: what is wrong, why it matters, and
// the exact page that fixes it. Read from the owner's own Supabase settings where we are allowed to; otherwise listed as
// things to check. Supabase's built-in email sender only writes to members of the owner's own team, a couple an hour
// (their docs, read 8 Dec 2026), so without this step a customer signing up never receives anything.

export type AuthSettings = { site_url?: string | null; smtp_host?: string | null; mailer_autoconfirm?: boolean | null }

export interface SetupStep {
  id: 'links' | 'emails' | 'awake'
  state: 'done' | 'todo' | 'check' | 'tip'
  title: string
  detail: string
  links?: { label: string; href: string }[]
  copy?: string
}

const page = (ref: string, path: string) => `https://supabase.com/dashboard/project/${ref}${path}`

export function setupSteps(ref: string, settings: AuthSettings | null, appUrl: string | null): SetupStep[] {
  const urlPage = { label: 'Open URL Configuration', href: page(ref, '/auth/url-configuration') }
  const broken = !!settings && /^$|\/\/(localhost|127\.0\.0\.1)/i.test(settings.site_url ?? '')

  const links: SetupStep = settings && !broken
    ? { id: 'links', state: 'done', title: 'Email links go to the right place', detail: 'Set for you.' }
    : {
        id: 'links', state: settings ? 'todo' : 'check', title: 'Point email links at your app',
        detail: appUrl ? 'Set Site URL to your app’s address, or the "Confirm email" link opens a page that does not work.' : 'Publish first, then set Site URL to your app’s address. Until then the "Confirm email" link opens a page that does not work.',
        links: [urlPage], ...(appUrl ? { copy: appUrl } : {}),
      }

  const emailChoices = [
    { label: 'Add your email sender', href: page(ref, '/auth/smtp') },
    { label: 'Or switch Confirm email off', href: page(ref, '/auth/providers') },
  ]
  const emails: SetupStep = settings?.mailer_autoconfirm
    ? { id: 'emails', state: 'done', title: 'People can sign up straight away', detail: 'Confirm email is off, so nobody waits for a message. Anyone can sign up with an address that is not theirs.' }
    : settings?.smtp_host
      ? { id: 'emails', state: 'done', title: 'Sign-up emails use your own sender', detail: 'Anyone can receive them.' }
      : {
          id: 'emails', state: settings ? 'todo' : 'check', title: 'Your customers will not get the sign-up email yet',
          detail: 'Supabase’s built-in sender only writes to people in your own Supabase team, about 2 an hour. Add your own email sender, or switch Confirm email off.',
          links: emailChoices,
        }

  const awake: SetupStep = {
    id: 'awake', state: 'tip', title: 'A free database goes to sleep',
    detail: 'Supabase pauses a free project after about a week with no use, and your app stops loading data until you wake it.',
    links: [{ label: 'Open my database', href: page(ref, '') }],
  }
  return [links, emails, awake]
}

/** One line for the box shown after publishing, or nothing when sign-up works. */
export function setupWarning(steps: SetupStep[], appUrl: string): string | undefined {
  const open = steps.filter(s => s.state === 'todo' || s.state === 'check')
  if (!open.length) return undefined
  return open.map(s => `${s.title}${s.id === 'links' ? `: set Site URL to ${appUrl}` : ''}.`).join(' ') + ' Open Login & data to finish.'
}
