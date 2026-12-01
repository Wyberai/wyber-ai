import type { Kind, ProjectType } from './types'

const WEBSITE: Record<string, string> = {
  'local-service': 'a local business people visit, call or book: clinic, salon, repair, gym, laundry. Also the neutral choice when nothing else clearly fits',
  shop: 'a neighbourhood or retail shop selling goods: kirana, grocery, general store, clothing, hardware, stationery',
  food: 'food made and served: restaurant, cafe, bakery, caterer, tiffin service',
  catalogue: 'a business selling to other businesses by quote: manufacturer, wholesaler, exporter, distributor',
  store: 'an online shop where the owner explicitly wants buying online with a cart or checkout',
  portfolio: 'one person showing their work to get hired',
  firm: 'a professional practice: law, accounting, architecture, consulting, agency',
  education: 'coaching, school, tuition, courses or training',
  event: 'ONE dated occasion people attend or register for: conference, expo, festival, wedding, workshop',
  community: 'a non-profit, society, club, temple or trust',
  listings: 'a set of items people browse and enquire about: property, rentals, tours, jobs',
  product: 'a landing page for a software product or app',
  publication: 'a blog, magazine, news site or podcast',
  stay: 'a place people stay: hotel, homestay, resort, hostel',
}

const APP: Record<string, string> = {
  register: 'keeping or saving a list or collection of people or things: members, patients, tenants, stock, a library, a catalogue of saved items, even when they are rated or tagged',
  tracker: 'logging things as they happen, where the date of each entry is the point: expenses, workouts, habits, visits',
  booking: 'people booked into time slots: clinic, salon, classes',
  billing: 'money owed to the owner, and the documents that ask for it: bills, invoices, quotations, estimates, udhaar',
  pipeline: 'ONLY when the main daily work is moving records through named stages until each is finished: leads, orders, job cards, applications. Having users, steps or a dashboard is not enough',
  other: 'none of the above: a game, calculator, marketplace, social app, learning app, or a tool whose main job is to create, generate, send or analyse something (media, documents, messages, reports)',
}

export const KINDS: Record<ProjectType, Record<string, string>> = { website: WEBSITE, webapp: APP, saas: APP, mobile: APP }

/** What to use when the model cannot be trusted: never a specialised kind (an event site for a grocer is the failure this prevents). */
export const NEUTRAL_KIND: Record<ProjectType, Kind> = { website: 'local-service', webapp: 'register', saas: 'register', mobile: 'register' }

/** The project type names used by the generate route, mapped to the four here. */
export function toProjectType(routeType: string | null | undefined): ProjectType {
  return routeType === 'website' || routeType === 'saas' || routeType === 'mobile' ? routeType : 'webapp'
}
