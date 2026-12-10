// What each social network accepts, and how to open it with a post ready. These work today with no sign-in and no approval from the
// network: the person opens the network from here with the text filled in, and presses its own Post button.
// (Signing in to read and publish is a separate step: each network has to approve the app first.)

import { plural } from '@/lib/plural'

export type NetworkId = 'linkedin' | 'x' | 'facebook' | 'instagram' | 'reddit'

export interface Network {
  id: NetworkId
  label: string
  /** The longest post the network takes. */
  maxChars: number
  /** Reddit posts need a title. */
  titleMax?: number
  maxHashtags?: number
  /** Instagram posts are a picture or video with a caption: they cannot be sent without one. */
  needsMedia?: boolean
  /** How the writing should sound, given to the writer. */
  tone: string
  /** What the person does after pressing the button. */
  how: string
}

export const NETWORKS: Network[] = [
  { id: 'linkedin', label: 'LinkedIn', maxChars: 3000, maxHashtags: 5, tone: 'Professional but human, first person, short paragraphs, one clear idea, a plain call to action. At most three hashtags.', how: 'LinkedIn opens with your text in the box. Add the picture or video there, then press Post.' },
  { id: 'x', label: 'X', maxChars: 280, maxHashtags: 2, tone: 'Short, direct and specific. One idea. At most two hashtags.', how: 'X opens with your text ready. Add the picture or video there, then press Post.' },
  { id: 'facebook', label: 'Facebook', maxChars: 5000, maxHashtags: 3, tone: 'Warm and friendly, like talking to regular customers. A question or an offer works well.', how: 'Facebook opens with your link ready. Paste the text from Copy, add the picture or video, then press Post.' },
  { id: 'instagram', label: 'Instagram', maxChars: 2200, maxHashtags: 30, needsMedia: true, tone: 'A hook in the first line, then two or three short lines. Visual, friendly. Put 5 to 10 relevant hashtags at the end.', how: 'Instagram has no web posting link. Download the media, copy the caption, then post from the Instagram app.' },
  { id: 'reddit', label: 'Reddit', maxChars: 10000, titleMax: 300, tone: 'Plain and honest, no selling language. Useful to the community first. Say who you are in one line.', how: 'Reddit opens with the title and text ready. Choose the community and check its rules on self-promotion before you post.' },
]

export const networkById = (id: string): Network | undefined => NETWORKS.find(n => n.id === id)

export interface Post { text: string; title?: string; media?: string }

/** X counts every link as 23 characters whatever its length. */
export function lengthOf(network: NetworkId, text: string): number {
  if (network !== 'x') return text.length
  return text.replace(/https?:\/\/\S+/g, 'x'.repeat(23)).length
}

export const hashtagsIn = (text: string): string[] => text.match(/(^|\s)#[\p{L}\p{N}_]{2,}/gu)?.map(h => h.trim()) ?? []

/** What is wrong with a post for this network, in plain words. Empty when it can be sent. */
export function problemsWith(network: NetworkId, post: Post): string[] {
  const n = networkById(network)
  if (!n) return ['Unknown network.']
  const out: string[] = []
  const text = post.text.trim()
  if (!text) out.push('Write something first.')
  const len = lengthOf(network, text)
  if (len > n.maxChars) out.push(`${plural(len - n.maxChars, 'character')} too long for ${n.label} (${len} of ${n.maxChars}).`)
  if (n.maxHashtags && hashtagsIn(text).length > n.maxHashtags && network !== 'instagram') out.push(`Too many hashtags for ${n.label}. Keep to ${n.maxHashtags}.`)
  if (network === 'instagram' && hashtagsIn(text).length > 30) out.push('Instagram allows at most 30 hashtags.')
  if (n.needsMedia && !post.media) out.push('Instagram needs a picture or video. Add one.')
  if (network === 'reddit') {
    const title = (post.title ?? '').trim()
    if (!title) out.push('Reddit needs a title.')
    else if (title.length > (n.titleMax ?? 300)) out.push(`The title is ${plural(title.length - (n.titleMax ?? 300), 'character')} too long.`)
  }
  return out
}

/** Cuts a text to the limit at a word end, so a draft that runs over still fits. */
export function fitTo(network: NetworkId, text: string): string {
  const n = networkById(network)
  const t = text.trim()
  if (!n || lengthOf(network, t) <= n.maxChars) return t
  let cut = t.slice(0, n.maxChars - 1)
  while (lengthOf(network, cut) > n.maxChars - 1 && cut.length) cut = cut.slice(0, -1)
  const lastSpace = cut.lastIndexOf(' ')
  return (lastSpace > cut.length * 0.6 ? cut.slice(0, lastSpace) : cut).replace(/[\s,.;:]+$/, '') + '…'
}

const enc = encodeURIComponent
const isHttps = (s?: string) => !!s && /^https:\/\//i.test(s)

/** The address that opens the network with this post ready, or null when the network has none. */
export function openLink(network: NetworkId, post: Post, link?: string): string | null {
  const url = isHttps(link) ? link! : ''
  const text = post.text.trim()
  switch (network) {
    case 'x': return `https://x.com/intent/post?text=${enc(text)}${url ? `&url=${enc(url)}` : ''}`
    case 'linkedin': return `https://www.linkedin.com/feed/?shareActive=true&text=${enc(url && !text.includes(url) ? `${text}\n\n${url}` : text)}`
    case 'facebook': return url ? `https://www.facebook.com/sharer/sharer.php?u=${enc(url)}` : 'https://www.facebook.com/'
    case 'reddit': return `https://www.reddit.com/submit?type=TEXT&title=${enc((post.title ?? '').trim())}&text=${enc(url && !text.includes(url) ? `${text}\n\n${url}` : text)}`
    case 'instagram': return null
  }
}
