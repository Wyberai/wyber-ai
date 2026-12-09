// The businesses every release is tried against. Each says what the owner would type and what must then be possible.
// All of them are made up. Add one whenever a customer's app fails to do its job.

export interface Brief {
  id: string
  kind: 'webapp' | 'website' | 'saas'
  prompt: string
  /** The owner charges for what each person took, so the app must work the bills out itself. */
  bills?: boolean
  /** The app must keep records of things matching each of these. */
  keeps?: RegExp[]
}

export const BRIEFS: Brief[] = [
  { id: 'tiffin', kind: 'webapp', bills: true, keeps: [/customer/i, /meal|tiffin|deliver/i, /bill/i], prompt: 'A web app for my tiffin service in Pune. I keep my customers, mark who takes lunch or dinner each day, and make the monthly bill so I can see who has not paid.' },
  { id: 'milk', kind: 'webapp', bills: true, keeps: [/customer|house|home/i, /deliver|milk|entr/i, /bill/i], prompt: 'My dairy in Nashik delivers milk every morning. Each house has its own rate per litre. I want to note litres given each day and make every house a bill at the end of the month.' },
  { id: 'water-jars', kind: 'webapp', bills: true, keeps: [/customer|office|client/i, /deliver|jar/i, /bill/i], prompt: 'I supply water jars to offices in Hyderabad. Each office pays its own price per jar. Record jars delivered daily and make monthly bills.' },
  { id: 'tuition', kind: 'webapp', keeps: [/student/i, /fee|payment|bill/i], prompt: 'I run tuition classes in Jaipur. Keep my students, their monthly fee, and who has paid this month.' },
  { id: 'clinic', kind: 'webapp', keeps: [/patient/i, /appointment|visit|booking/i], prompt: 'Appointment book for my physiotherapy clinic in Indore: patients, their appointments and what each visit was for.' },
  { id: 'gym', kind: 'webapp', keeps: [/member/i, /fee|payment|bill|renewal|plan/i], prompt: 'Gym members and fees for my gym in Kochi. Who joined, which plan, when it expires and who owes money.' },
  { id: 'udhaar', kind: 'webapp', keeps: [/customer|bill|udhaar|account/i], prompt: 'Udhaar book for my kirana shop in Surat: who bought on credit, how much they owe and a reminder for late payers.' },
  { id: 'job-cards', kind: 'webapp', keeps: [/job|repair/i], prompt: 'Job cards for my two wheeler workshop in Coimbatore: customer, vehicle number, problem, status and charges.' },
  { id: 'gym-saas', kind: 'saas', keeps: [/member/i], prompt: 'A SaaS for gym owners in India to manage members, fees and daily check-ins, with monthly plans for the gym owners.' },
  { id: 'bakery-site', kind: 'website', prompt: 'A website for Sweet Crumb, a neighbourhood bakery in Pune. My WhatsApp number is 9000000001.' },
  { id: 'clinic-site', kind: 'website', prompt: 'A website for Dr Rao dental clinic in Mysuru with an enquiry form. Email care@example.org' },
]
