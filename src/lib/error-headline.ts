// The one line of a build error worth showing in a bar: the line that names a file and position, else the first line that is not a generic header.

const POSITION = /[\w@./\\-]+\.(?:tsx?|jsx?|mjs|css|json|html|md):\d+(?::\d+)?/
const GENERIC = /^(?:error:\s*)?build failed with \d+ errors?:?$/i

export function errorHeadline(error: string | null | undefined, max = 140): string {
  const lines = String(error ?? '').split(/\r?\n/).map(l => l.trim()).filter(Boolean)
  const line = lines.find(l => POSITION.test(l)) ?? lines.find(l => !GENERIC.test(l)) ?? lines[0] ?? ''
  return line.slice(0, max)
}
