// A component used on a screen but never imported or written ("ShieldCheck is not defined") builds fine and crashes on opening.
// Deliberately narrow so it does not cry wolf: a name is reported only when the file mentions it nowhere except as a tag.

export function missingComponents(files: Record<string, string>): { path: string; name: string }[] {
  const found: { path: string; name: string }[] = []
  for (const [path, text] of Object.entries(files)) {
    if (!/\.(tsx|jsx)$/.test(path)) continue
    const code = text.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/(^|[^:\\])\/\/.*$/gm, '$1')
    // A tag, not a type argument (useState<User>) and not a tag written inside quotes.
    const tags = new Set(Array.from(code.matchAll(/(?<![\w$."'`])<([A-Z][A-Za-z0-9_$]*)(?=[\s/>])/g), m => m[1]))
    for (const name of tags) {
      const elsewhere = code.replace(new RegExp(`</?${name.replace(/\$/g, '\\$')}(?![\\w$])`, 'g'), ' ')
      if (!new RegExp(`(?<![\\w$])${name.replace(/\$/g, '\\$')}(?![\\w$])`).test(elsewhere)) found.push({ path, name })
    }
  }
  return found
}
