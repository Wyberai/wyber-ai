// What it takes to run a business, listed by the job to be done and shown beside the chat in both views.
// `how` says honestly what the person has to do; `open` is the screen that does it, `ask` a request for the chat.

export type How = 'Built in' | 'Sign in' | 'One click' | 'Your key' | 'AI adds it'
export interface Plugin { name: string; does: string; how: How; open?: string; ask?: string; kit?: string; service?: string; connect?: 'hubspot' | 'googlesheets' | 'slack' | 'gmail' }
export interface PluginGroup { job: string; plugins: Plugin[] }

const WEB: PluginGroup[] = [
  { job: 'Where enquiries go', plugins: [
    { name: 'Google Sheets', does: 'Each form entry becomes a row', how: 'Sign in', connect: 'googlesheets' },
    { name: 'Gmail', does: 'Each form entry is emailed to you', how: 'Sign in', connect: 'gmail' },
    { name: 'HubSpot', does: 'Each form entry becomes a contact', how: 'Sign in', connect: 'hubspot' },
    { name: 'Slack', does: 'Each form entry is posted to your team', how: 'Sign in', connect: 'slack' },
  ] },
  { job: 'Get paid', plugins: [
    { name: 'Razorpay', does: 'Take payments in India', how: 'Your key', open: 'payments' },
    { name: 'Stripe', does: 'Take card payments worldwide', how: 'Your key', open: 'payments' },
    { name: 'Dodo Payments', does: 'Payments with tax handled', how: 'Your key', open: 'payments' },
  ] },
  { job: 'Sign-in and records', plugins: [
    { name: 'Login and database', does: 'Sign in to Supabase once; it stays connected', how: 'Sign in', open: 'tools' },
  ] },
  { job: 'Talk to customers', plugins: [
    { name: 'WhatsApp button', does: 'Visitors message you in one tap', how: 'One click', open: 'tools', kit: 'whatsapp-button' },
    { name: 'Resend', does: 'Send email from your app', how: 'Your key', open: 'connectors', service: 'resend' },
    { name: 'SendGrid', does: 'Send email in bulk', how: 'Your key', open: 'connectors', service: 'sendgrid' },
    { name: 'Twilio', does: 'Send SMS and WhatsApp messages', how: 'Your key', open: 'connectors', service: 'twilio' },
  ] },
  { job: 'Bookings and places', plugins: [
    { name: 'Cal.com', does: 'Let people book a time', how: 'AI adds it', ask: 'Add Cal.com booking so people can pick a time. Ask me for my Cal.com link.' },
    { name: 'Google Maps', does: 'Show where you are', how: 'AI adds it', ask: 'Add a Google Map showing our location. Ask me for the address.' },
  ] },
  { job: 'Know your visitors', plugins: [
    { name: 'Visitor counts', does: 'Visits to your published app, no cookies', how: 'Built in', open: 'analytics' },
    { name: 'Google Analytics', does: 'Count visitors in your Google account', how: 'One click', open: 'tools', kit: 'google-analytics' },
    { name: 'PostHog', does: 'See what people click', how: 'One click', open: 'tools', kit: 'posthog' },
  ] },
  { job: 'Know when it breaks', plugins: [
    { name: 'Error emails', does: 'An email and a Fix it button when a visitor hits an error', how: 'Built in', open: 'analytics' },
    { name: 'Sentry', does: 'A full record of errors', how: 'One click', open: 'tools', kit: 'sentry' },
  ] },
  { job: 'Your other tools', plugins: [
    { name: 'Notion', does: 'Read and write pages', how: 'Your key', open: 'connectors', service: 'notion' },
    { name: 'Airtable', does: 'Read and write tables', how: 'Your key', open: 'connectors', service: 'airtable' },
    { name: 'Zapier', does: 'Reach thousands of other apps', how: 'Your key', open: 'connectors', service: 'zapier' },
    { name: 'Make or n8n', does: 'Start your automations', how: 'Your key', open: 'connectors', service: 'make' },
  ] },
  { job: 'AI inside your app', plugins: [
    { name: 'OpenAI', does: 'Answer questions in your app', how: 'Your key', open: 'connectors', service: 'openai' },
    { name: 'Claude', does: 'Answer questions in your app', how: 'Your key', open: 'connectors', service: 'anthropic' },
    { name: 'Gemini', does: 'Answer questions in your app', how: 'Your key', open: 'connectors', service: 'gemini' },
  ] },
]

// Phone apps cannot take the web add-ons, so only what works for them is offered.
const PHONE: PluginGroup[] = [
  { job: 'Sign-in and records', plugins: [{ name: 'Login and database', does: 'Accounts and data on your own Supabase', how: 'Your key', open: 'database' }] },
  { job: 'Know when it breaks', plugins: [{ name: 'Crash reports and usage', does: 'An email when the app hits an error', how: 'One click', open: 'publish' }] },
  { job: 'Reach people', plugins: [
    { name: 'Web version', does: 'Open the app from a link, no store needed', how: 'One click', open: 'publish' },
    { name: 'WhatsApp', does: 'Message you from inside the app', how: 'AI adds it', ask: 'Add a button that opens a WhatsApp chat with us. Ask me for the number.' },
  ] },
]

export const businessPlugins = (phone: boolean): PluginGroup[] => (phone ? PHONE : WEB)
export const pluginCount = (phone: boolean): number => businessPlugins(phone).reduce((n, g) => n + g.plugins.length, 0)
