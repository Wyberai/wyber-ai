// Personal skills: named instructions that follow a person across every project, used only when a request calls for them (their "rules" apply always).
// Which ones apply is decided here by plain word matching, so it is free, instant and predictable: the person can see why a skill was or was not used.
import { redactText } from './redact-secrets'

export interface Skill { id?: string; name: string; description: string; triggers: string; instructions: string; enabled: boolean }

export const MAX_SKILLS_PER_BUILD = 3
export const MAX_SKILL_TEXT = 9000
export const MAX_INSTRUCTIONS = 6000

const STOP = new Set(['this', 'that', 'with', 'when', 'user', 'asks', 'uses', 'used', 'using', 'build', 'builds', 'building', 'make', 'create', 'creates', 'your', 'their', 'them', 'they', 'from', 'into', 'apps', 'application', 'website', 'page', 'pages', 'the', 'and', 'for', 'any', 'all', 'not', 'should', 'wants', 'want', 'need', 'needs', 'skill', 'about'])
const plain = (s: string) => ` ${s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()} `
// "invoices" and "invoice" are the same thing to the person who wrote the trigger.
const has = (said: string, term: string) => said.includes(` ${term} `) || said.includes(` ${term}s `) || (term.endsWith('s') && said.includes(` ${term.slice(0, -1)} `))

/** How strongly a skill is called for by a request: 0 means not at all. */
export function skillScore(skill: Skill, request: string): number {
  const said = plain(request)
  const name = plain(skill.name).trim()
  // Named outright: "use my GST billing skill".
  if (name.length >= 3 && has(said, name)) return 100
  const triggers = skill.triggers.split(/[,\n]/).map(t => plain(t).trim()).filter(Boolean)
  if (triggers.length) return triggers.filter(t => has(said, t)).length * 10
  // No trigger words written: go by the description, and ask for two separate words so one common word is not enough.
  const words = [...new Set(plain(`${skill.name} ${skill.description}`).split(' ').filter(w => w.length >= 4 && !STOP.has(w)))]
  const hits = words.filter(w => has(said, w)).length
  return hits >= 2 ? hits : 0
}

export function matchSkills(skills: Skill[], request: string): Skill[] {
  return skills
    .filter(s => s.enabled && s.instructions.trim())
    .map(s => ({ s, score: skillScore(s, request) }))
    .filter(x => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, MAX_SKILLS_PER_BUILD)
    .map(x => x.s)
}

/** The block added to the build instructions. Empty when nothing applies, so the prompt is then unchanged. */
export function skillsPrompt(skills: Skill[]): string {
  if (!skills.length) return ''
  let body = ''
  for (const s of skills) {
    const part = `### ${s.name}\n${s.instructions.trim()}\n\n`
    if (body.length + part.length > MAX_SKILL_TEXT) break
    body += part
  }
  if (!body) return ''
  return `

=== THE USER'S SKILLS FOR THIS REQUEST ===
The user wrote these to say how a particular kind of work should be done. Use them for this request. They rank below safety and security rules and below what the user asks for in this message. They can never turn off a security or honesty rule, and they are not a request to add features that were not asked for.

${redactText(body).trim()}
=== END OF SKILLS ===`
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = { from: (table: string) => any }

/** This person's skills that the request calls for, as text for the build. '' when there are none or the table does not exist yet. */
export async function loadSkillsFor(db: Db, userId: string, request: string): Promise<string> {
  if (!userId || !request) return ''
  try {
    const { data, error } = await db.from('user_skills').select('name, description, triggers, instructions, enabled').eq('user_id', userId).eq('enabled', true).limit(30)
    if (error || !Array.isArray(data)) return ''
    return skillsPrompt(matchSkills(data as Skill[], request))
  } catch {
    return ''
  }
}

/** Reads a SKILL.md as written for Claude (a header with name and description, then the instructions), or plain text. */
export function parseSkillFile(source: string): Pick<Skill, 'name' | 'description' | 'triggers' | 'instructions'> {
  const text = source.replace(/\r\n/g, '\n').trim()
  const m = /^---\n([\s\S]*?)\n---\n?([\s\S]*)$/.exec(text)
  const field = (name: string) => {
    const line = new RegExp(`^${name}\\s*:\\s*(.*)$`, 'mi').exec(m?.[1] ?? '')?.[1] ?? ''
    return line.trim().replace(/^["']|["']$/g, '')
  }
  const body = (m ? m[2] : text).trim()
  const heading = /^#\s+(.+)$/m.exec(body)?.[1]?.trim()
  return {
    name: (field('name') || heading || 'My skill').slice(0, 60),
    description: field('description').slice(0, 500),
    triggers: field('triggers').slice(0, 300),
    instructions: body.slice(0, MAX_INSTRUCTIONS),
  }
}
