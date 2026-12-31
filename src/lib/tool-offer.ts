// Spots a tool named in what is being typed, so the chat can offer to connect it.

// Names that are also everyday words are left out or need their capital letter.
const TOOLS: { id: string; name: string; match: RegExp }[] = [
  ['stripe', 'Stripe', /\bStripe\b/], ['paypal', 'PayPal', /\bpaypal\b/i], ['razorpay', 'Razorpay', /\brazorpay\b/i],
  ['lemonsqueezy', 'Lemon Squeezy', /\blemon ?squeezy\b/i], ['supabase', 'Supabase', /\bsupabase\b/i], ['firebase', 'Firebase', /\bfirebase\b/i],
  ['clerk', 'Clerk', /\bClerk (auth|login|sign[- ]?in)\b/i], ['auth0', 'Auth0', /\bauth0\b/i], ['mongodb', 'MongoDB Atlas', /\bmongo ?db\b/i],
  ['openai', 'OpenAI', /\bopenai\b/i], ['resend', 'Resend', /\bResend (email|api)\b/i], ['sendgrid', 'SendGrid', /\bsendgrid\b/i],
  ['twilio', 'Twilio', /\btwilio\b/i], ['whatsapp-business', 'WhatsApp Business', /\bwhatsapp business\b/i],
  ['cloudinary', 'Cloudinary', /\bcloudinary\b/i], ['posthog', 'PostHog', /\bposthog\b/i], ['mixpanel', 'Mixpanel', /\bmixpanel\b/i],
  ['sentry', 'Sentry', /\bSentry\b/], ['notion', 'Notion API', /\bNotion\b/], ['mapbox', 'Mapbox', /\bmapbox\b/i],
  ['google-maps', 'Google Maps', /\bgoogle maps\b/i], ['google-calendar', 'Google Calendar', /\bgoogle calendar\b/i],
  ['shopify', 'Shopify Storefront', /\bshopify\b/i], ['algolia', 'Algolia', /\balgolia\b/i],
].map(([id, name, match]) => ({ id: id as string, name: name as string, match: match as RegExp }))

/** At most two, in the order above, and never one that is already connected. */
export function toolsNamed(text: string, connected: string[] = []): { id: string; name: string }[] {
  return TOOLS.filter(t => !connected.includes(t.id) && t.match.test(text)).slice(0, 2).map(({ id, name }) => ({ id, name }))
}

export const OFFERED_TOOL_IDS = TOOLS.map(t => t.id)
