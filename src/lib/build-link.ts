// A link that starts a build: /build-this?idea=... A build spends credits, so opening a link never starts one by itself:
// the person reads the words and presses the button.
export const MAX_IDEA = 2000

export function ideaFromLink(value: string | string[] | undefined): string {
  const text = (Array.isArray(value) ? value[0] : value) ?? ''
  // Characters that hide or reorder text are removed, so what is read is what gets built.
  return text.replace(/[\u0000-\u0008\u000b-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, '').trim().slice(0, MAX_IDEA)
}

/** What a chat bot answers when someone sends it an idea. */
export function chatReply(text: string): string {
  const idea = text.trim().startsWith('/') ? '' : ideaFromLink(text)
  if (idea.length < 10) return 'Tell me in a sentence or two what you want to build, and I will send you a link that starts it.'
  const site = (process.env.NEXT_PUBLIC_APP_URL || 'https://wyberai.com').replace(/\/$/, '')
  return `Open this to see your idea and start the build:\n${site}/build-this?idea=${encodeURIComponent(idea)}${text.length > MAX_IDEA ? '\n\nYour message was long, so only the first part is in the link.' : ''}`
}
