// A question the builder asks instead of guessing, shown in the chat as buttons. It travels inside the reply as a fenced block so it
// is saved and shown again like any other message. The builder can only ask on edits, and only when BUILDER_ASK=on.
export const builderAskOn = () => process.env.BUILDER_ASK === 'on'

export const ASK_LANG = 'wyberask'
export interface Ask { question: string; options: string[] }

export const ASK_TOOL_DEF = {
  name: 'ask_user',
  description: 'Ask the person one question with 2 to 4 short answers to choose from. Use it instead of writing files, and only when the answer would change what you build and you cannot work it out from the request or the project.',
  input_schema: {
    type: 'object' as const,
    properties: {
      question: { type: 'string' as const, description: 'One short question in plain words.' },
      options: { type: 'array' as const, items: { type: 'string' as const }, description: '2 to 4 short answers.' },
    },
    required: ['question', 'options'],
  },
}

export const ASK_RULE = '\n\n━━━ ASKING ━━━\nIf a choice would change what you build and you cannot tell which is wanted, call ask_user once instead of writing files. Whenever you would otherwise stop and ask in words (which page, which item, which of two behaviours), call ask_user instead, with the likely answers as the options, and write no text before or after the call, because the question is shown from it. Do not ask about small details: choose well and build. Never ask twice in a row.'

const clean = (v: unknown, max: number) => String(v ?? '').replace(/[`<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, max)

/** A usable question, or null. */
export function toAsk(input: unknown): Ask | null {
  const raw = input as { question?: unknown; options?: unknown } | null
  if (!raw || !Array.isArray(raw.options)) return null
  const question = clean(raw.question, 300)
  const options = [...new Set(raw.options.map(o => clean(o, 80)).filter(Boolean))].slice(0, 4)
  return question && options.length >= 2 ? { question, options } : null
}

export const askBlock = (ask: Ask) => `\n\`\`\`${ASK_LANG}\n${JSON.stringify(ask)}\n\`\`\`\n`

export const hasAskBlock = (text: string) => new RegExp('```' + ASK_LANG + '\\n[\\s\\S]*?\\n```').test(text)

export function parseAskBlockBody(body: string): Ask | null {
  try { return toAsk(JSON.parse(body)) } catch { return null }
}
