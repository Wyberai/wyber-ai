// Pictures and videos for a post. The owner picks the model, the length and the sound, and can say what they want to see.
// Prices are fal's list prices (model pages, checked 26 Dec 2026): known before anything is made, so what is shown is what
// is charged. Nothing here is offered until FAL_KEY is set.

import { creditsFor } from './pricing'
import type { Card, Profile } from './studio'

export type MediaKind = 'picture' | 'video'
export interface Choice { kind: MediaKind; model: string; seconds?: number; sound?: boolean; instruction: string }

export interface MediaModel {
  id: string
  kind: MediaKind
  label: string
  /** fal model to use from words alone, and from a starting photo (null where it cannot take one). */
  fromText: string
  fromPhoto: string | null
  lengths?: number[]
  /** What one run costs us, in US dollars. */
  usd: (c: { seconds: number; sound: boolean; photo: boolean }) => number
  input: (c: { prompt: string; seconds: number; sound: boolean; photo: string }) => Record<string, unknown>
}

export const MEDIA_MODELS: MediaModel[] = [
  {
    id: 'quick', kind: 'picture', label: 'Quick picture', fromText: 'fal-ai/flux/schnell', fromPhoto: null,
    usd: () => 0.003,
    input: () => ({ image_size: 'square_hd' }),
  },
  {
    id: 'good', kind: 'picture', label: 'Good picture', fromText: 'fal-ai/nano-banana-2', fromPhoto: 'fal-ai/nano-banana-2/edit',
    usd: () => 0.08,
    input: ({ photo }) => ({ resolution: '1K', aspect_ratio: '1:1', output_format: 'jpeg', ...(photo ? { image_urls: [photo] } : {}) }),
  },
  {
    id: 'kling', kind: 'video', label: 'Standard video', fromText: 'fal-ai/kling-video/v2.6/pro/text-to-video', fromPhoto: 'fal-ai/kling-video/v2.6/pro/image-to-video', lengths: [5, 10],
    usd: ({ seconds, sound }) => seconds * (sound ? 0.14 : 0.07),
    input: ({ seconds, sound, photo }) => ({ duration: String(seconds), generate_audio: sound, ...(photo ? { start_image_url: photo } : { aspect_ratio: '9:16' }) }),
  },
  {
    id: 'seedance', kind: 'video', label: 'Lively video', fromText: 'bytedance/seedance-2.0/fast/text-to-video', fromPhoto: 'bytedance/seedance-2.0/fast/image-to-video', lengths: [5, 10],
    // Sound comes with it at no extra cost.
    usd: ({ seconds }) => seconds * 0.2419,
    input: ({ seconds, sound, photo }) => ({ duration: String(seconds), resolution: '720p', aspect_ratio: '9:16', generate_audio: sound, ...(photo ? { image_url: photo } : {}) }),
  },
  {
    id: 'veo', kind: 'video', label: 'Premium video', fromText: 'fal-ai/veo3.1/fast', fromPhoto: 'fal-ai/veo3.1/fast/image-to-video', lengths: [4, 8],
    usd: ({ seconds, sound }) => seconds * (sound ? 0.15 : 0.1),
    input: ({ seconds, sound, photo }) => ({ duration: `${seconds}s`, resolution: '720p', aspect_ratio: '9:16', generate_audio: sound, ...(photo ? { image_url: photo } : {}) }),
  },
]

export const modelFor = (kind: MediaKind, id: unknown): MediaModel | undefined => MEDIA_MODELS.find(m => m.kind === kind && m.id === id)

export const mediaOn = () => !!process.env.FAL_KEY

/** A checked choice with its price, or a plain reason it cannot be made. */
export function priceOf(kind: MediaKind, body: Record<string, unknown>, photo: boolean): { choice: Choice; model: MediaModel; credits: number; seconds: number; sound: boolean } | { error: string } {
  const model = modelFor(kind, body.model ?? (kind === 'picture' ? 'good' : 'kling'))
  if (!model) return { error: 'That choice is not on offer.' }
  if (photo && !model.fromPhoto) return { error: `${model.label} cannot start from your photo. Pick another, or take the photo off.` }
  const seconds = model.lengths ? (model.lengths.includes(body.seconds as number) ? (body.seconds as number) : model.lengths[0]) : 0
  const sound = model.kind === 'video' && body.sound === true
  const instruction = typeof body.instruction === 'string' ? body.instruction.replace(/\s+/g, ' ').trim().slice(0, 600) : ''
  return { model, seconds, sound, credits: creditsFor(model.usd({ seconds, sound, photo })), choice: { kind, model: model.id, seconds, sound, instruction } }
}

const about = (p: Profile | null, c: Card) => [p?.sells ? `The business sells: ${p.sells}` : '', p?.city ? `It is in ${p.city}.` : '', `The post says: ${c.text.slice(0, 500)}`].filter(Boolean).join('\n')
const NO_TEXT = 'No words, letters, numbers, logos or watermarks anywhere in it.'

/** Our default command, with the owner's own words on top of it: theirs win where the two differ. */
export function mediaPrompt(kind: MediaKind, p: Profile | null, c: Card, instruction: string, photo: boolean): string {
  const base = kind === 'picture'
    ? `A natural, true-to-life photograph for a small business's social media post.`
    : `A short, natural vertical video for a small business's social media post.`
  return [
    base,
    photo ? 'Use the product in the given photo exactly as it is: do not change its shape, colours or parts.' : '',
    about(p, c),
    p?.always ? `How the owner always wants things: ${p.always}` : '',
    instruction ? `What the owner asks for this time, which comes first: ${instruction}` : '',
    // Asked for words in the picture: the owner's call.
    /\b(text|words?|write|caption|sign|logo)\b/i.test(instruction) ? '' : NO_TEXT,
  ].filter(Boolean).join('\n')
}

/** What the browser needs to show prices: every model, length and sound, with and without a photo. */
export function priceList() {
  return MEDIA_MODELS.map(m => ({
    id: m.id, kind: m.kind, label: m.label, lengths: m.lengths ?? [], photo: !!m.fromPhoto,
    credits: Object.fromEntries((m.lengths ?? [0]).flatMap(s => [false, true].map(sound => [`${s}:${sound ? 1 : 0}`, creditsFor(m.usd({ seconds: s, sound, photo: false }))]))),
  }))
}
export type PriceList = ReturnType<typeof priceList>
