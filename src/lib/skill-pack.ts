// Skills and saved requests as one file, to move between accounts or give to a teammate. Keys are blanked on the way out,
// and a skill from a file arrives switched off: its instructions steer builds, so the person reads it first.
import { MAX_INSTRUCTIONS, type Skill } from './user-skills'
import { MAX_SAVED, readSaved } from './saved-requests'
import { redactText } from './redact-secrets'

export const MAX_PACK_SKILLS = 30

export const makePack = (skills: Skill[], requests: string[]) => JSON.stringify({
  wyberSkillPack: 1,
  skills: skills.map(s => ({ name: s.name, description: s.description, triggers: s.triggers, instructions: redactText(s.instructions) })),
  requests: requests.map(r => redactText(r)),
}, null, 2)

/** Null when the file is not one of these. `have` is the names already there, which are left as they are. */
export function readPack(text: string, have: string[]): { skills: Skill[]; requests: string[] } | null {
  let data: { wyberSkillPack?: unknown; skills?: unknown; requests?: unknown }
  try { data = JSON.parse(text) } catch { return null }
  if (data?.wyberSkillPack !== 1 || !Array.isArray(data.skills)) return null
  const taken = new Set(have.map(n => n.trim().toLowerCase()))
  const str = (v: unknown, max: number) => typeof v === 'string' ? v.trim().slice(0, max) : ''
  const skills: Skill[] = []
  for (const raw of data.skills.slice(0, MAX_PACK_SKILLS) as Record<string, unknown>[]) {
    const skill = { name: str(raw?.name, 60), description: str(raw?.description, 500), triggers: str(raw?.triggers, 300), instructions: str(raw?.instructions, MAX_INSTRUCTIONS), enabled: false }
    if (!skill.name || !skill.instructions || taken.has(skill.name.toLowerCase())) continue
    taken.add(skill.name.toLowerCase()); skills.push(skill)
  }
  return { skills, requests: readSaved(JSON.stringify(data.requests ?? [])).slice(0, MAX_SAVED) }
}
