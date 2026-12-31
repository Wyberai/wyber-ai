// Finding something said earlier in this project's chat. Only runs when the person searches; nothing is remembered or summarised.
import { stripInternalMarkers } from '@/lib/file-parser'

export interface Said { id: string; role: string; content: string; timestamp: number }
export interface Hit { id: string; role: string; timestamp: number; before: string; match: string; after: string; full: string }

const plain = (text: string) => stripInternalMarkers(text)
  .replace(/<(file|edit)\b[\s\S]*?(<\/\1>|$)/g, ' ')
  .replace(/<\/?(reasoning|thinking)>/g, ' ')
  .replace(/\s+/g, ' ')
  .trim()

/** Newest first. Every word must appear; the snippet is around the first one. */
export function searchChat(messages: Said[], query: string, max = 30): Hit[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  if (!words.length || words.join('').length < 2) return []
  const hits: Hit[] = []
  for (let i = messages.length - 1; i >= 0 && hits.length < max; i--) {
    const m = messages[i]
    const text = plain(m.content)
    const low = text.toLowerCase()
    if (!words.every(w => low.includes(w))) continue
    const at = low.indexOf(words[0])
    hits.push({
      id: m.id, role: m.role, timestamp: m.timestamp, full: text,
      before: (at > 60 ? '…' : '') + text.slice(Math.max(0, at - 60), at),
      match: text.slice(at, at + words[0].length),
      after: text.slice(at + words[0].length, at + words[0].length + 90) + (at + words[0].length + 90 < text.length ? '…' : ''),
    })
  }
  return hits
}
