// What each connector is for, in plain words: what it does for your business, and when you need it. Shown on the connector's card,
// so nobody has to guess what a name like "Pinecone" or "Convex" means before they press it. Short on purpose.

export interface Explain { for: string; when: string }

export const EXPLAIN: Record<string, Explain> = {
  // Database and sign-in
  supabase: { for: 'Keeps your records (customers, orders, bookings) and your sign-in in your own account, so they stay when the page closes.', when: 'Any app that remembers things or has people signing in. This is the usual first connection.' },
  firebase: { for: 'Google\'s service for sign-in and for storing records.', when: 'If you already use Firebase. Otherwise Supabase is the one WyberAi sets up with you.' },
  planetscale: { for: 'A MySQL database kept online.', when: 'If your team already runs on MySQL.' },
  neon: { for: 'A Postgres database kept online, with no server to run.', when: 'If you want plain Postgres without the extras Supabase brings.' },
  mongodb: { for: 'A database that stores flexible documents instead of tables.', when: 'If your data does not fit rows and columns, or you already use Mongo.' },
  convex: { for: 'A database that updates every open screen the moment something changes.', when: 'Live boards and shared screens where everyone must see changes at once.' },
  clerk: { for: 'Ready-made sign-in, sign-up and profile screens.', when: 'If you want a hosted login instead of the one built into your Supabase.' },
  auth0: { for: 'Sign-in with company rules: Google login, extra verification, single sign-on.', when: 'Bigger teams or customers who ask for single sign-on.' },
  appwrite: { for: 'An open-source backend: sign-in, records and files in one place.', when: 'If you want to run your own backend or already use Appwrite.' },
  prisma: { for: 'A tool developers use to read and write the database safely from code.', when: 'Developer projects with their own database. Most apps here do not need it.' },
  // Payments
  stripe: { for: 'Takes card payments, subscriptions and invoices from your customers, into your own Stripe account.', when: 'When you sell to customers who pay by card, mostly outside India.' },
  lemonsqueezy: { for: 'Sells digital products and software, and handles tax on the sale for you.', when: 'Selling downloads, licences or software subscriptions worldwide.' },
  paypal: { for: 'Lets customers pay with their PayPal account.', when: 'If your customers expect PayPal at checkout.' },
  razorpay: { for: 'Takes UPI, card and net-banking payments into your own Razorpay account.', when: 'When you sell to customers in India.' },
  // AI
  openai: { for: 'Adds chat, writing, images or speech to your app using OpenAI\'s models, on your own key.', when: 'When the app itself should answer, write or summarise for your users.' },
  anthropic: { for: 'Adds chat, analysis or writing to your app using Claude, on your own key.', when: 'When the app itself should answer, write or summarise for your users.' },
  replicate: { for: 'Runs image, video and audio models for your app.', when: 'When your users should be able to make pictures, video or sound.' },
  huggingface: { for: 'Runs open models for text, images and audio.', when: 'When you want a specific open model rather than a big provider.' },
  pinecone: { for: 'Lets your app search by meaning, so "refund policy" finds the page that says "returns".', when: 'A help centre or knowledge search over your own documents.' },
  langchain: { for: 'A toolkit developers use to chain AI steps together.', when: 'Developer projects with several AI steps. Most apps here do not need it.' },
  // Email and messages
  resend: { for: 'Sends your app\'s emails: receipts, password resets, booking confirmations.', when: 'Any app that emails its customers. Make sure it sends from your own domain.' },
  sendgrid: { for: 'Sends your app\'s emails, from small notices to large mailings.', when: 'If you already use SendGrid or send in large volume.' },
  twilio: { for: 'Sends text messages and makes calls from your app.', when: 'One-time codes, appointment reminders, or delivery updates by SMS.' },
  'whatsapp-business': { for: 'Sends order updates and answers customers on WhatsApp, from your own business number.', when: 'When your customers are on WhatsApp more than email.' },
  pusher: { for: 'Pushes changes to open screens straight away, without a page refresh.', when: 'Live notifications, live counters, shared screens.' },
  stream: { for: 'Adds chat between your users, with channels and replies.', when: 'Marketplaces and communities where users talk to each other.' },
  knock: { for: 'Sends one notification across in-app, email, push and Slack, with each person\'s preferences.', when: 'When you send many kinds of notices and people want to choose how.' },
  // Files and media
  cloudinary: { for: 'Stores pictures and video, and resizes them to fit each screen.', when: 'Apps where people upload photos, such as products or profiles.' },
  uploadthing: { for: 'Lets people upload files to your app with a ready-made button.', when: 'Documents, photos or attachments from your users.' },
  'aws-s3': { for: 'Stores large numbers of files in your own Amazon account.', when: 'If you already use AWS or need to keep many large files.' },
  mux: { for: 'Stores and plays video smoothly on any connection.', when: 'Apps that host video lessons or clips.' },
  // Analytics and errors
  posthog: { for: 'Shows what people do in your app: pages, clicks, where they stop.', when: 'After launch, to see why people leave before they finish.' },
  mixpanel: { for: 'Counts the steps people take, like sign-up to first order.', when: 'After launch, to find where you lose customers.' },
  sentry: { for: 'Tells you when your app breaks for someone, and where.', when: 'Before you have real customers, so you hear about problems first.' },
  'vercel-analytics': { for: 'Counts visitors and page views on your published app.', when: 'A simple traffic count with nothing to set up.' },
  plausible: { for: 'Counts visitors without cookies, so there is no banner to show.', when: 'A private, simple traffic count.' },
  // Content
  sanity: { for: 'A place where you or your team edit text and pictures, and the app shows the latest.', when: 'When someone other than you updates the content often.' },
  contentful: { for: 'A place where your team edits content for many pages or apps.', when: 'Bigger content teams.' },
  strapi: { for: 'An open-source place to edit content, which you host yourself.', when: 'If you want to own and host the content tool.' },
  notion: { for: 'Reads pages and tables from your Notion, so the app can show them.', when: 'If your content or records already live in Notion.' },
  // Maps and search
  mapbox: { for: 'Shows maps and works out routes and distances.', when: 'Delivery, store finders and anything with locations.' },
  'google-maps': { for: 'Shows Google Maps, addresses and places.', when: 'Store finders and anything where people type an address.' },
  algolia: { for: 'Search that answers as people type, even across thousands of items.', when: 'Large catalogues where the built-in search is too slow or too plain.' },
  typesense: { for: 'Fast search as people type, which you can host yourself.', when: 'If you want search you control.' },
  // Booking and selling
  cal: { for: 'Lets customers pick a time and book you, with reminders.', when: 'Consultations, classes and appointments.' },
  'google-calendar': { for: 'Puts bookings on your Google Calendar and checks it for free times.', when: 'When you already live in Google Calendar.' },
  shopify: { for: 'Shows products from your Shopify store inside your own app.', when: 'If your catalogue and stock already live in Shopify.' },
  snipcart: { for: 'Adds a shopping cart and checkout to any site.', when: 'A small shop on a site that is not built as a store.' },
  // Other parts of the editor
  github: { for: 'Keeps a copy of your app\'s code in your own GitHub, with every change recorded.', when: 'When you want your code outside WyberAi, or developers working with you.' },
  domain: { for: 'Puts your app on your own web address, like yourbusiness.com.', when: 'Before you tell customers about it.' },
  sheets: { for: 'Sends what people fill in on your app to a Google Sheet you own.', when: 'When you want enquiries and orders in a spreadsheet your team already uses.' },
}

export function explainFor(id: string): Explain | null {
  return EXPLAIN[id] ?? null
}
