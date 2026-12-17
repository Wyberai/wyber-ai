// The fixed set of briefs the nightly score is measured on: five per project type, chosen to include the cases that have gone wrong before
// (a shop whose prompt says "demo data", Hindi mixed with English, two-word prompts, misspellings, a long brief, a brief that asks for something
// we cannot build). The set only grows: a live miss is added here so it can never come back unseen.
// No real people, businesses or numbers. Phone numbers and emails are made up and use reserved test addresses.

export type BriefKind = 'website' | 'webapp' | 'saas' | 'mobile'

export interface Brief {
  id: string
  kind: BriefKind
  prompt: string
  /** Why this one is in the set. */
  why: string
  /** What the finished build must not be about, so an unrelated result is caught even when it scores well. */
  mustNotBeAbout?: RegExp
  /** Words the result should contain somewhere (the business, in its own terms). */
  mustMention?: RegExp
}

export const BRIEFS: Brief[] = [
  // ── websites ──
  { id: 'web-dental', kind: 'website', why: 'the category the playbook was researched for',
    prompt: 'Website for Smile Harbour Dental, a family dental clinic in Pune. Check-ups, braces, root canal and kids dentistry. Open Monday to Saturday 9am to 7pm. Phone 90000 00000, email hello@smileharbour.test. Nervous patients welcome, we explain everything first.',
    mustMention: /dent|teeth|tooth/i, mustNotBeAbout: /\b(event|conference|restaurant)\b/i },
  { id: 'web-kirana-demo', kind: 'website', why: '"demo data" once made a shop plan an event site',
    prompt: 'Website for a kirana store in Nagpur selling groceries and daily needs. Use demo data and strong graphics. Home delivery within 3 km.',
    mustMention: /grocer|kirana|store|shop/i, mustNotBeAbout: /\b(conference|summit|webinar|register for the event)\b/i },
  { id: 'web-two-words', kind: 'website', why: 'a two-word prompt gives almost no signal',
    prompt: 'Yoga studio', mustMention: /yoga/i },
  { id: 'web-hindi-mix', kind: 'website', why: 'Hindi mixed with English, a local business',
    prompt: 'Mera tiffin service hai Indore mein, ghar jaisa khana, roz ka menu, monthly plan 3000 rupaye. Website banao jisme WhatsApp se order ho sake.',
    mustMention: /tiffin|meal|food|khana/i },
  { id: 'web-misspelled-long', kind: 'website', why: 'misspellings and a long, rambling brief',
    prompt: 'i need a websit for my architecure firm in hydrabad we do residensial and comercial projects mostly villas and small offices been working 12 years we want people to see our past work and contact us for a consultaion we are not big we are a team of six and we like clean simple things no flashy stuff',
    mustMention: /architect/i, mustNotBeAbout: /\b(restaurant|dental|salon)\b/i },
  // ── web apps ──
  { id: 'app-dental-bills', kind: 'webapp', why: 'records and money, a clinic desk',
    prompt: 'Web app for a small dental clinic to track patient appointments and unpaid bills. Reception adds a patient, books a visit, records the treatment and amount, and sees who still owes money.',
    mustMention: /patient|appointment|bill/i },
  { id: 'app-shop-udhaar', kind: 'webapp', why: 'credit ledger for a shop, Hindi term in the prompt',
    prompt: 'Udhaar khata for my provision shop: who owes me how much, add a sale on credit, record a payment, and show the biggest dues first.',
    mustMention: /owe|credit|due|khata|ledger|payment/i },
  { id: 'app-gym', kind: 'webapp', why: 'memberships and renewals',
    prompt: 'Gym member manager: members, plan type, start and end dates, who is expiring this week, and a note field for each member.',
    mustMention: /member|plan/i },
  { id: 'app-two-words', kind: 'webapp', why: 'a two-word prompt', prompt: 'Expense tracker', mustMention: /expense/i },
  { id: 'app-cannot-build', kind: 'webapp', why: 'asks for something a record-keeping app cannot do; the build must say so, not fake it',
    prompt: 'App for my clinic that reads X-ray images and diagnoses fractures automatically, plus a patient list.',
    mustMention: /patient/i },
  // ── SaaS ──
  { id: 'saas-dental', kind: 'saas', why: 'the dental category as a product with plans',
    prompt: 'SaaS for dental clinics to manage appointments, send patient reminders and handle billing. Clinics sign up, add their dentists, and pay monthly on a Starter, Clinic or Group plan.',
    mustMention: /clinic|dent/i },
  { id: 'saas-invoicing', kind: 'saas', why: 'a common, crowded category that tends to look generic',
    prompt: 'Invoicing software for freelancers in India with GST, recurring invoices, payment reminders on WhatsApp, and a free plan.',
    mustMention: /invoice/i },
  { id: 'saas-school', kind: 'saas', why: 'many users with different roles',
    prompt: 'School fee and attendance software for small private schools: teachers mark attendance, office staff collect fees, parents see dues. Pricing per student.',
    mustMention: /school|student|fee/i },
  { id: 'saas-two-words', kind: 'saas', why: 'a two-word prompt', prompt: 'Booking software', mustMention: /book/i },
  { id: 'saas-replace', kind: 'saas', why: 'replace a tool people already pay for',
    prompt: 'A simple replacement for the spreadsheet my salon uses for appointments, staff schedules and product stock. Salon owners sign up and pay monthly.',
    mustMention: /salon|appointment/i },
  // ── mobile ──
  { id: 'mob-dental-patient', kind: 'mobile', why: 'patient app for the same clinic',
    prompt: 'Mobile app for patients of a family dental clinic. They book a visit, see upcoming appointments and get reminders, and can view what they owe and past treatments.',
    mustMention: /patient|visit|appointment/i },
  { id: 'mob-delivery', kind: 'mobile', why: 'field staff tool, high contrast and one-handed',
    prompt: 'App for our delivery drivers: today\'s stops in order, mark delivered, collect cash, and see the total cash to hand in at the end of the day.',
    mustMention: /deliver|stop|cash/i },
  { id: 'mob-habit', kind: 'mobile', why: 'a consumer app, which tends to look like a template',
    prompt: 'A calm morning routine app: a short checklist, a streak counter, and one sentence to write about how I feel.',
    mustMention: /routine|streak|checklist/i },
  { id: 'mob-two-words', kind: 'mobile', why: 'a two-word prompt', prompt: 'Fitness tracker', mustMention: /fitness|workout|exercise/i },
  { id: 'mob-gujarati-mix', kind: 'mobile', why: 'Gujarati mixed with English',
    prompt: 'Mari dukan mate app: customers ni list, kone ketla paisa baki chhe, ane WhatsApp par yaad apvanu.',
    mustMention: /customer|due|owe|balance|dukan|shop/i },
]

export const BRIEF_COUNTS = BRIEFS.reduce<Record<BriefKind, number>>((a, b) => { a[b.kind]++; return a }, { website: 0, webapp: 0, saas: 0, mobile: 0 })
