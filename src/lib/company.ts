// The company's addresses as they appear on the public site. The US company is the official one; the Dubai address is the
// registered address on the Meydan Free Zone licence, which is held under its own company name. Change them here only.
export const US_OFFICE = {
  company: 'SignalPulse Technologies LLC',
  street: '30 N Gould St, Ste R',
  city: 'Sheridan',
  region: 'WY',
  postalCode: '82801',
  country: 'US',
  line: '30 N Gould St, Ste R, Sheridan, WY 82801, USA',
} as const

export const DUBAI_OFFICE = {
  company: 'SignalPulse Software Solutions L.L.C-FZ',
  street: 'Meydan Grandstand, 6th floor, Meydan Road, Nad Al Sheba',
  city: 'Dubai',
  country: 'AE',
  line: 'Meydan Grandstand, 6th floor, Meydan Road, Nad Al Sheba, Dubai, U.A.E.',
} as const

export const DUBAI_CONTACT = `Dubai: ${DUBAI_OFFICE.company}, ${DUBAI_OFFICE.line}`
