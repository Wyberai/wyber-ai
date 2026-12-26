// Pictures and videos for a post, made with our own accounts and charged in credits.
// Pictures use the same image model and price as the rest of the product. Video (Seedance on fal) stays off until a
// key is set and a price has been chosen: SOCIAL_VIDEO_CREDITS is that price, so nothing is sold at a guessed one.

import { IMAGE_GEN_COST } from '@/lib/credits'
import type { Card, Profile } from './studio'

export const VIDEO_MODEL = 'bytedance/seedance-2.0/fast/text-to-video'
export const VIDEO_INPUT = { duration: '5', resolution: '720p', aspect_ratio: '9:16', generate_audio: true }

export const pictureCredits = () => IMAGE_GEN_COST

/** The price of one video, or null while video is not switched on. Server only. */
export function videoCredits(): number | null {
  const n = Number(process.env.SOCIAL_VIDEO_CREDITS)
  return process.env.FAL_KEY && Number.isInteger(n) && n > 0 ? n : null
}

const about = (p: Profile | null, c: Card) => [p?.sells ? `The business sells: ${p.sells}` : '', p?.city ? `It is in ${p.city}.` : '', `The post says: ${c.text.slice(0, 500)}`].filter(Boolean).join('\n')
const NO_TEXT = 'No words, letters, numbers, logos or watermarks anywhere in it.'

export const picturePrompt = (p: Profile | null, c: Card) => `A natural, true-to-life photograph for a small business's social media post.\n${about(p, c)}\n${NO_TEXT}`
export const videoPrompt = (p: Profile | null, c: Card) => `A short, natural vertical video for a small business's social media post.\n${about(p, c)}\n${NO_TEXT}`
