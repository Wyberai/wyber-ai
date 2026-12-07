// General view's words for screens whose own words are written for developers. Developer mode keeps the originals.
// (English only for now; translations are switched off in the app.)

/** The "Save customer data" window. Keys are the ones the window already uses. */
export const PLAIN_DATA_WORDS: Record<string, string> = {
  connectSupabaseModalTitle: 'Sign-in and saved data',
  connectSupabaseModalSubtitle: 'Let people sign in, and keep what they enter online instead of only on their device',
  supabaseConnectedLabel: 'Data storage connected',
  connectedExplainer: 'Your app is not using it yet. The button below asks WyberAi to change your app so that it saves what people enter. This uses credits.',
  wireAppNowBtn: 'Make my app save data online',
  connectWithSupabaseBtn: 'Set up data storage',
  pickerIntro: 'Choose where to keep your data, or make a new place for it.',
  pickerAccountNoticePrefix: 'This list comes from the',
  pickerAccountNoticeBold: 'Supabase account you just signed in to',
  pickerAccountNoticeSuffix: '. Check that this is the account where you want your customers’ information kept.',
  noExistingProjectsMsg: 'You have none yet. Make a new one below.',
  newProjectBtn: '+ Make a new one',
  namePromptForNewProject: 'A name for your data storage:',
  dbPasswordPrompt: 'Make up a password for your data storage, and keep it somewhere safe:',
  supabaseConnectionFailedRetry: 'The connection did not finish. Please try again.',
  couldNotLoadProjects: 'Your data storage list could not be loaded.',
  couldNotLinkProject: 'It could not be connected. Please try again.',
  couldNotCreateProject: 'It could not be made. Please try again.',
  noSupabaseOrgFound: 'Your Supabase account is not ready yet. Finish setting it up there, then try again.',
}

export const PLAIN_DATA_INTRO = 'Your data is kept with Supabase, a separate online storage company. You need an account with them; they offer a free plan. The button takes you there to sign in or sign up.'

export const PLAIN_NOTES_EXAMPLE = `For example:

What my business does
We run a two-chair salon in Pune.

Who it is for
Women and men from nearby, mostly regulars.

How I like things
Simple English. Prices in rupees.

Never change
Our shop name and phone number.`

export const PLAIN_SECURITY_HEADING = 'What needs your attention'

export const PLAIN_APPEARANCE = { title: 'How WyberAi looks', note: 'Changes this screen, not your app' }

export const PLAIN_PAYMENTS = {
  intro: 'Take money from your customers inside your app. Choose a payment company. You need your own account with them. They give you secret codes, which you enter once. Then the AI is asked to add the payment steps to your app.',
  connected: '✓ A payment company is already set up for this app.',
  footer: 'WyberAi stores your secret codes encrypted. Publishing is blocked if it recognises a secret code written into your app. Make a test payment before you rely on it.',
  providers: {
    stripe: 'Cards and repeat payments, in many countries',
    razorpay: 'For India: UPI, cards and net banking',
    lemonsqueezy: 'For digital products. It handles sales tax for you',
    paypal: 'A PayPal pay button',
  } as Record<string, string>,
}

/** What the Google check looks for, by the check's id. */
export const PLAIN_GOOGLE_CHECKS: Record<string, string> = {
  title: 'Your page has a title',
  description: 'There is a short summary for search results',
  opengraph: 'Your link shows a picture and title when shared',
  'twitter-card': 'Your link looks right when shared on X (Twitter)',
  'structured-data': 'Search engines are told what your business is',
  canonical: 'Search engines know your main web address',
  viewport: 'Pages fit a phone screen',
  favicon: 'Your site has a small icon in the browser tab',
  'alt-text': 'Pictures have descriptions for people who cannot see them',
  'lang-attr': 'The page says which language it is in',
  heading: 'The page has a clear main heading',
  'lazy-loading': 'Pictures load as people scroll to them',
  analytics: 'Visitors can be counted',
  'cookie-consent': 'Visitors are asked about cookies',
  'custom-404': 'There is a helpful “page not found” page',
  robots: 'Search engines are told they may look',
  sitemap: 'Search engines get a list of your pages',
  'llms-txt': 'AI assistants can read your site',
}

/** Plain names for the pieces the “add the missing basics” button adds. */
export const PLAIN_BASICS: Record<string, string> = {
  'Per-page SEO meta tags': 'A title and summary for each page',
  'Favicon + app icons': 'A small icon for your site',
  'robots.txt': 'Lets search engines look',
  'sitemap.xml': 'A list of your pages for search engines',
  'robots.txt + sitemap.xml': 'Helps search engines find your pages',
  'Analytics scaffold': 'Ready for counting visitors',
  'Empty states + onboarding checklist': 'Helpful first screens for new people',
  'Empty states': 'Helpful screens when there is nothing yet',
  'Custom 404 / error page': 'A helpful “something went wrong” page',
  'Custom 404 page': 'A helpful “page not found” page',
}

export const PLAIN_GOOGLE = {
  title: 'Can people find you?',
  intro: 'WyberAi looks through your app for things that help it show up on Google and look good when someone shares the link. It checks what is in your app. It cannot promise a place in search results.',
  run: 'Check my app (100 credits)',
  confirm: 'Yes, check (100 credits)',
  heading: 'Google and sharing check',
  basicsTitle: 'Add the missing basics',
  basicsText: 'Asks WyberAi to add the pieces below, such as privacy and terms pages. Read any legal pages it writes before you rely on them. It is charged like a large change.',
  basicsButton: 'Add the missing basics',
}

export const PLAIN_CHAT_KEYS = {
  why: 'This needs an account with another company. Enter the codes they gave you, or continue without them to try a version that does not use them.',
  save: 'Save these and continue',
  skip: 'Continue without them',
  placeholder: 'Enter your codes above, or choose “Continue without them”',
}
