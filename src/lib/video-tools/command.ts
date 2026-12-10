// The command for a video, written for the person's own project so they only have to edit it. A short one-line brief:
// what to show, how it should move, and what to leave out (words on the screen never render well).

import type { ModelCall } from '@/lib/build-spec/types'

const clean = (s: string, n: number) => s.replace(/\s+/g, ' ').trim().slice(0, n)

/** Used when no AI is available: built straight from the project's name and what it was asked to be. */
export function plainCommand(name: string, firstPrompt: string): string {
  const what = clean(firstPrompt, 160)
  return clean(`A calm, cinematic 5 second video for ${clean(name, 60) || 'my business'}${what ? `: ${what}` : ''}. Slow camera movement, natural light, real places and people, no text or logos on screen.`, 400)
}

export async function suggestCommand(context: string, name: string, firstPrompt: string, call: ModelCall | null): Promise<string> {
  const fallback = plainCommand(name, firstPrompt)
  if (!call) return fallback
  try {
    const { text } = await call(
      'You write one text-to-video command for a small business website. Reply with only the command: one paragraph, under 60 words. Say what is shown, how the camera moves, the light and the mood. Use plain concrete things a camera can film. Never ask for words, logos or captions on screen. No quotation marks.',
      `The business:\n${context.slice(0, 2500)}\n\nWrite the command for a short video that suits the top of their home page.`,
    )
    const out = clean(text.replace(/^["'\s]+|["'\s]+$/g, ''), 500)
    return out.length >= 20 ? out : fallback
  } catch {
    return fallback
  }
}
