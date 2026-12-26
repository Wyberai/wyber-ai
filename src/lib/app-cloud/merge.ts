// Two people saving the same list must not wipe each other out. The login kit sends a whole saved value (usually a list of records) each
// time, so the server merges it with what is there, using what that device last had as the common starting point.

type Json = unknown
const isObject = (v: Json): v is Record<string, Json> => !!v && typeof v === 'object' && !Array.isArray(v)
const isRecords = (v: Json): v is Record<string, Json>[] =>
  Array.isArray(v) && v.every(x => isObject(x) && (typeof x.id === 'string' || typeof x.id === 'number'))
const same = (a: Json, b: Json) => JSON.stringify(a) === JSON.stringify(b)

function merge(base: Json, mine: Json, theirs: Json): Json {
  if (same(mine, theirs) || same(theirs, base)) return mine
  if (same(mine, base)) return theirs
  if (isRecords(mine) && isRecords(theirs)) {
    const by = (list: Json) => new Map((isRecords(list) ? list : []).map(r => [String(r.id), r]))
    const b = by(base), m = by(mine), t = by(theirs)
    const out: Json[] = []
    for (const id of new Set([...m.keys(), ...t.keys()])) {
      const [was, ours, other] = [b.get(id), m.get(id), t.get(id)]
      if (ours && other) out.push(merge(was, ours, other))
      // Only one side has it. New there: keep. Known before and untouched by the side that has it: the other side deleted it.
      else {
        const left = (ours ?? other)!
        if (!was || !same(was, left)) out.push(left)
      }
    }
    return out
  }
  if (isObject(mine) && isObject(theirs)) {
    const was = isObject(base) ? base : {}
    const out: Record<string, Json> = {}
    for (const k of new Set([...Object.keys(mine), ...Object.keys(theirs)])) {
      if (k in mine && k in theirs) out[k] = merge(was[k], mine[k], theirs[k])
      else {
        const left = k in mine ? mine[k] : theirs[k]
        if (!(k in was) || !same(was[k], left)) out[k] = left
      }
    }
    return out
  }
  return mine
}

/** Saved values are text. Anything that is not JSON is simply replaced by the later save. */
export function mergeValues(base: string | undefined, mine: string, theirs: string | undefined): string {
  if (theirs === undefined || theirs === mine || theirs === base) return mine
  try {
    return JSON.stringify(merge(base === undefined ? undefined : JSON.parse(base), JSON.parse(mine), JSON.parse(theirs)))
  } catch {
    return mine
  }
}
