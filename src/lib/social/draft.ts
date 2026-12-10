// Posts written for the person's own business, one per network, in that network's style and within its limit.
// The writer is told never to invent a price, award, phone number or customer quote: anything it does not know is left out.
// When the writer is not available, a plain draft is made from the project's name and what it was asked to be.

import type { ModelCall } from '@/lib/build-spec/types'
import { NETWORKS, fitTo, networkById, type NetworkId, type Post } from './networks'

export type Drafts = Partial<Record<NetworkId, Post>>
export type Idea = { day: string; network: NetworkId; idea: string }

export const GOALS = [
  { id: 'offer', label: 'A new offer', say: 'Tell people about a new offer or service.' },
  { id: 'video', label: 'A new video', say: 'Share a new video and invite people to watch it.' },
  { id: 'story', label: 'A customer story', say: 'Tell a short story about how we helped someone. Do not invent names or quotes.' },
  { id: 'tip', label: 'A useful tip', say: 'Share one useful tip from our field that helps a customer.' },
  { id: 'behind', label: 'Behind the scenes', say: 'Show how we do our work day to day.' },
  { id: 'festival', label: 'A festival greeting', say: 'Send a warm greeting for the coming festival and say when we are open.' },
] as const

const clean = (s: string, n: number) => s.replace(/\s+/g, ' ').trim().slice(0, n)

/** The draft used when no writer is available: honest, short and generic enough to be safe. */
export function plainDraft(network: NetworkId, name: string, firstPrompt: string, goal: string): Post {
  const who = clean(name, 60) || 'our business'
  const about = clean(firstPrompt, 140)
  const say = clean(goal, 160) || `A little about ${who}.`
  const body = [`${who}${about ? `: ${about}` : ''}`, say].join('\n\n')
  if (network === 'reddit') return { title: clean(`${who}: ${say}`, 140), text: `${body}\n\nI run this, and I would value your honest feedback.` }
  if (network === 'x') return { text: fitTo('x', `${who}. ${say}`) }
  return { text: fitTo(network, body) }
}

const parseJson = (reply: string): unknown => {
  const json = /[[{][\s\S]*[\]}]/.exec(reply)?.[0]
  if (!json) return null
  try { return JSON.parse(json) } catch { return null }
}

export async function writeDrafts(context: string, name: string, firstPrompt: string, goal: string, networks: NetworkId[], call: ModelCall | null): Promise<Drafts> {
  const wanted = networks.filter(n => networkById(n))
  const out: Drafts = {}
  if (call && wanted.length) {
    const styles = wanted.map(id => { const n = networkById(id)!; return `- ${id} (${n.label}, at most ${n.maxChars} characters${n.titleMax ? ', also a title' : ''}): ${n.tone}` }).join('\n')
    try {
      const { text } = await call(
        'You write social media posts for a small business. Reply with only a JSON object. Its keys are the network ids you are asked for. Each value is {"text": "..."}, and for reddit also {"title": "..."}. Write the way a real owner would speak: plain words, concrete things, no buzzwords, at most two emojis. Never invent a price, discount, award, phone number, address or customer quote. If a detail is not in the business facts, leave it out. Do not put the business name in capitals. Do not add hashtags unless the network style asks for them.',
        `The business:\n${context.slice(0, 2500)}\n\nWhat the post is about: ${goal || 'introduce the business to new customers'}\n\nNetworks and their style:\n${styles}`,
      )
      const data = parseJson(text) as Record<string, { text?: unknown; title?: unknown }> | null
      if (data && typeof data === 'object') {
        for (const id of wanted) {
          const d = data[id]
          if (d && typeof d.text === 'string' && d.text.trim().length >= 10) {
            out[id] = { text: fitTo(id, d.text), ...(id === 'reddit' ? { title: clean(typeof d.title === 'string' ? d.title : '', networkById('reddit')!.titleMax ?? 300) || clean(name, 100) } : {}) }
          }
        }
      }
    } catch { /* the plain drafts below fill in */ }
  }
  for (const id of wanted) if (!out[id]) out[id] = plainDraft(id, name, firstPrompt, goal)
  return out
}

export async function weekIdeas(context: string, name: string, call: ModelCall | null): Promise<Idea[]> {
  const days = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']
  const ids = NETWORKS.map(n => n.id)
  const fallback = (): Idea[] => [
    { day: 'Monday', network: 'linkedin', idea: `Introduce ${clean(name, 40) || 'the business'} and who it helps.` },
    { day: 'Tuesday', network: 'instagram', idea: 'A photo from a normal working day.' },
    { day: 'Wednesday', network: 'facebook', idea: 'Ask regular customers one question about what they want next.' },
    { day: 'Thursday', network: 'x', idea: 'One useful tip from your field, in one line.' },
    { day: 'Friday', network: 'instagram', idea: 'A short video showing how the work is done.' },
    { day: 'Saturday', network: 'facebook', idea: 'Say what is on offer this weekend and when you are open.' },
    { day: 'Sunday', network: 'linkedin', idea: 'What you learned this week from a customer.' },
  ]
  if (!call) return fallback()
  try {
    const { text } = await call(
      `You plan a week of social media posts for a small business. Reply with only a JSON array of 7 objects, one per day (${days.join(', ')}), each {"day": "...", "network": one of ${ids.join(', ')}, "idea": "one sentence about what to post"}. Ideas must be things the owner can really do this week with a phone: a photo, a short video, a tip, a question to customers, an offer they already have. Do not invent offers, prices or events.`,
      `The business:\n${context.slice(0, 2500)}`,
    )
    const list = parseJson(text)
    if (Array.isArray(list)) {
      const ideas = list.filter((i): i is Idea => !!i && typeof i.day === 'string' && typeof i.idea === 'string' && ids.includes(i.network)).slice(0, 7).map(i => ({ day: clean(i.day, 12), network: i.network, idea: clean(i.idea, 200) }))
      if (ideas.length >= 5) return ideas
    }
  } catch { /* fall through */ }
  return fallback()
}
