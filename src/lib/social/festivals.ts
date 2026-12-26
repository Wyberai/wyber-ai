// Dates a business posts around. Kept as a checked list: a model guessing festival dates gets some wrong.
// 2027 dates cross-checked on 26 December 2026 against several published calendars (not the government order itself).
// `about` marks dates that depend on the moon and can move by a day. Add the next year before this one runs out.

export type Country = 'IN' | 'AE' | 'other'
export interface Festival { date: string; name: string; about?: boolean }

const EVERYWHERE: Festival[] = [
  { date: '2027-01-01', name: 'New Year' },
  { date: '2027-02-14', name: "Valentine's Day" },
  { date: '2027-03-08', name: "Women's Day" },
  { date: '2027-05-09', name: "Mother's Day" },
  { date: '2027-06-20', name: "Father's Day" },
]

const INDIA: Festival[] = [
  { date: '2027-01-15', name: 'Makar Sankranti and Pongal' },
  { date: '2027-01-26', name: 'Republic Day' },
  { date: '2027-03-10', name: 'Eid al-Fitr', about: true },
  { date: '2027-03-23', name: 'Holi' },
  { date: '2027-04-07', name: 'Ugadi and Gudi Padwa' },
  { date: '2027-04-14', name: 'Baisakhi' },
  { date: '2027-05-17', name: 'Bakrid', about: true },
  { date: '2027-08-15', name: 'Independence Day' },
  { date: '2027-08-17', name: 'Raksha Bandhan' },
  { date: '2027-08-25', name: 'Janmashtami' },
  { date: '2027-09-04', name: 'Ganesh Chaturthi' },
  { date: '2027-09-12', name: 'Onam' },
  { date: '2027-09-30', name: 'Navratri begins' },
  { date: '2027-10-02', name: 'Gandhi Jayanti' },
  { date: '2027-10-09', name: 'Dussehra' },
  { date: '2027-10-18', name: 'Karwa Chauth' },
  { date: '2027-10-27', name: 'Dhanteras' },
  { date: '2027-10-29', name: 'Diwali' },
  { date: '2027-11-14', name: "Guru Nanak Jayanti and Children's Day" },
  { date: '2027-12-25', name: 'Christmas' },
]

const UAE: Festival[] = [
  { date: '2027-02-08', name: 'Ramadan begins', about: true },
  { date: '2027-03-10', name: 'Eid al-Fitr', about: true },
  { date: '2027-05-16', name: 'Eid al-Adha', about: true },
  { date: '2027-06-06', name: 'Islamic New Year', about: true },
  { date: '2027-08-15', name: "The Prophet's Birthday", about: true },
  { date: '2027-12-02', name: 'UAE National Day' },
]

const day = (iso: string) => Date.parse(`${iso}T00:00:00Z`)

/** The dates coming up in the next `days`, soonest first. */
export function upcoming(country: Country, today: string, days = 45): (Festival & { inDays: number })[] {
  const list = [...EVERYWHERE, ...(country === 'IN' ? INDIA : country === 'AE' ? UAE : [])]
  return list
    .map(f => ({ ...f, inDays: Math.round((day(f.date) - day(today)) / 86_400_000) }))
    .filter(f => f.inDays >= 0 && f.inDays <= days)
    .sort((a, b) => a.inDays - b.inDays)
}
