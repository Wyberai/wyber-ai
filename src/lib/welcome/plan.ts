// What a person's answers change: where they land, which view they get, what is remembered and the order of the tour.
import { QUESTIONS, isLang, type Lang, type QuestionId, type TourId } from './copy'

export const newWelcomeOn = () => process.env.NEXT_PUBLIC_NEW_WELCOME === 'on'
export const LANG_KEY = 'wyber-welcome-lang'
export const WHO_KEY = 'wyber-welcome-who'

export type Answers = Partial<Record<QuestionId, string>>

/** Only known questions; an option id or the person's own short words. */
export function cleanAnswers(raw: unknown): Answers {
  const out: Answers = {}
  if (!raw || typeof raw !== 'object') return out
  for (const q of QUESTIONS) {
    const v = (raw as Record<string, unknown>)[q.id]
    if (typeof v !== 'string') continue
    const text = v.replace(/\s+/g, ' ').trim().slice(0, 300)
    if (text && (q.free || q.options.some(o => o.id === text))) out[q.id] = text
  }
  return out
}

export const destination = (a: Answers): string =>
  a.who === 'freelancer' ? '/clients?welcome=1'
    : a.goal === 'website' ? '/dashboard?new=website&tour=1'
      : a.goal === 'mobile' ? '/dashboard?new=mobile&tour=1'
        : '/dashboard?tour=1'

export const personaFor = (a: Answers) => (a.who === 'freelancer' ? 'agency' : a.who === 'business' ? 'enterprise' : a.who ? 'solo' : '')
export const viewFor = (a: Answers): 'developer' | 'simple' => (a.built === 'yes' || a.who === 'developer' ? 'developer' : 'simple')

const LABELS: Record<QuestionId, string> = { who: 'They describe themself as', work: 'They study, sell or work on', goal: 'They first want', built: 'Built software before', style: 'How to work with them' }
export const WELCOME_PREFIXES = Object.values(LABELS).map(l => `${l}:`)

/** Plain English facts for memory, whatever language the person answered in. */
export function memoryFacts(a: Answers, lang: Lang): { kind: 'business' | 'preference'; content: string }[] {
  const facts = QUESTIONS.flatMap(q => {
    const value = a[q.id]
    if (!value) return []
    const said = q.options.find(o => o.id === value)?.label.en ?? value
    return [{ kind: q.id === 'work' ? 'business' as const : 'preference' as const, content: `${LABELS[q.id]}: ${said}` }]
  })
  return isLang(lang) && lang !== 'en' ? [...facts, { kind: 'preference' as const, content: `${LABELS.style}: they chose ${{ hi: 'Hindi', kn: 'Kannada', ar: 'Arabic' }[lang]} at sign-up` }] : facts
}

export function tourOrder(who: string): TourId[] {
  const middle: TourId[] = who === 'business' ? ['grow', 'memory', 'safe', 'launch']
    : who === 'developer' || who === 'freelancer' ? ['safe', 'launch', 'memory', 'grow']
      : ['memory', 'safe', 'launch', 'grow']
  return ['start', 'preview', 'change', ...middle, 'help']
}
