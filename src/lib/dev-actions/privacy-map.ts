// "Personal data map": what personal information the project collects, where it goes, which outside services see visitors, and which
// privacy controls are in place. Reads the project's files only: no network, no model, no cost. It is a map to work from, not legal advice.
import { codeFiles } from './static-checks'
import { finish, type ActionContext, type ActionResult, type Finding } from './types'

type Kind = 'contact' | 'location' | 'identity' | 'financial' | 'sensitive' | 'tracking'
const FIELD_RULES: { kind: Kind; label: string; re: RegExp }[] = [
  { kind: 'contact', label: 'email address', re: /^(e[-_ ]?mail|email[-_ ]?address)$/i },
  { kind: 'contact', label: 'phone number', re: /^(phone|mobile|telephone|tel|whatsapp|contact[-_ ]?(no|number))(_?(no|number))?$/i },
  { kind: 'contact', label: 'name', re: /^(full[-_ ]?name|first[-_ ]?name|last[-_ ]?name|customer[-_ ]?name|your[-_ ]?name|name)$/i },
  { kind: 'location', label: 'address', re: /^(address|street|address[-_ ]?line\d?|city|pin[-_ ]?code|pincode|zip(code)?|postal[-_ ]?code)$/i },
  { kind: 'identity', label: 'date of birth', re: /^(dob|date[-_ ]?of[-_ ]?birth|birth[-_ ]?date|birthday)$/i },
  { kind: 'identity', label: 'government ID (Aadhaar, PAN or passport)', re: /^(aadhaar|aadhar|pan|pan[-_ ]?(no|number|card)|passport([-_ ]?(no|number))?)$/i },
  { kind: 'financial', label: 'bank or card details', re: /^(bank[-_ ]?account|account[-_ ]?(no|number)|ifsc|card[-_ ]?(no|number)|cvv|upi[-_ ]?id)$/i },
  { kind: 'sensitive', label: 'health information', re: /^(health|medical|diagnosis|condition|medication|allerg(y|ies))$/i },
  { kind: 'sensitive', label: 'religion, caste or similar', re: /^(religion|caste|ethnicity|sexual[-_ ]?orientation)$/i },
  { kind: 'location', label: 'precise location', re: /^(latitude|longitude|lat|lng|geo(location)?|gps)$/i },
  { kind: 'tracking', label: 'IP address', re: /^(ip|ip[-_ ]?address|user[-_ ]?agent)$/i },
  { kind: 'contact', label: 'photo', re: /^(photo|avatar|selfie|profile[-_ ]?(pic|picture|image))$/i },
]

const THIRD_PARTIES: { name: string; re: RegExp; sees: string }[] = [
  { name: 'Google Analytics / Tag Manager', re: /googletagmanager\.com|google-analytics\.com|\bgtag\(/i, sees: 'every visit, the pages seen and a device identifier' },
  { name: 'Meta (Facebook) Pixel', re: /connect\.facebook\.net|\bfbq\(/i, sees: 'every visit, linked to the visitor\'s Facebook profile if they are signed in there' },
  { name: 'Hotjar / Clarity (session recording)', re: /static\.hotjar\.com|clarity\.ms/i, sees: 'recordings of how visitors move and type on the page' },
  { name: 'Google Fonts', re: /fonts\.googleapis\.com|fonts\.gstatic\.com/i, sees: 'the visitor\'s IP address, because fonts load from Google' },
  { name: 'Google Maps', re: /maps\.googleapis\.com|google\.com\/maps\/embed/i, sees: 'the visitor\'s IP address and the places they look at' },
  { name: 'YouTube embed', re: /youtube(-nocookie)?\.com\/embed/i, sees: 'the visitor\'s IP address and that they opened the page' },
  { name: 'Chat widget (Intercom, Crisp, Tawk, Drift)', re: /widget\.intercom\.io|client\.crisp\.chat|embed\.tawk\.to|js\.driftt\.com/i, sees: 'what visitors type in the chat and their device details' },
  { name: 'Payments (Razorpay, Stripe, PayPal)', re: /checkout\.razorpay\.com|js\.stripe\.com|paypal\.com\/sdk/i, sees: 'card and payment details (the provider handles these, not your app)' },
]

const TRACKERS = /googletagmanager|google-analytics|\bgtag\(|connect\.facebook\.net|\bfbq\(|hotjar|clarity\.ms/i
const classify = (name: string): { kind: Kind; label: string } | null => {
  const n = name.trim().replace(/^["'`]|["'`]$/g, '')
  const rule = FIELD_RULES.find(r => r.re.test(n))
  return rule ? { kind: rule.kind, label: rule.label } : null
}

interface Seen { label: string; kind: Kind; where: Set<string>; how: Set<string> }

export function privacyMap(ctx: ActionContext): ActionResult {
  // JSON counts only when it looks like the app's own field spec (not package, lock or compiler files).
  const files = codeFiles(ctx.files, /\.(tsx?|jsx?|html|vue|svelte|sql|md)$/i).concat(codeFiles(ctx.files, /\.json$/i).filter(([p]) => !/(^|\/)(package(-lock)?|tsconfig[\w.-]*|vercel|components|manifest|\.eslintrc)\.json$/i.test(p) && /(spec|schema|model|field|entit|config)/i.test(p)))
  const seen = new Map<string, Seen>()
  const add = (name: string, file: string, how: string) => {
    const c = classify(name)
    if (!c) return
    const s = seen.get(c.label) ?? { label: c.label, kind: c.kind, where: new Set<string>(), how: new Set<string>() }
    s.where.add(file); s.how.add(how); seen.set(c.label, s)
  }
  const tables = new Set<string>()
  let passwordColumn = false
  for (const [path, text] of files) {
    // Form fields: the name, id or placeholder of an input.
    for (const m of text.matchAll(/<(?:input|textarea|select|[A-Z]\w*(?:Input|Field))\b[^>]*>/g)) {
      for (const a of m[0].matchAll(/\b(?:name|id|placeholder|type|autoComplete|aria-label)\s*=\s*["'{`]+\s*([\w -]{2,40})/gi)) {
        add(a[1].replace(/\s+/g, ' ').trim(), path, 'asked in a form')
        const word = a[1].trim().toLowerCase()
        if (word === 'email') add('email', path, 'asked in a form'); if (word === 'tel') add('phone', path, 'asked in a form')
      }
    }
    // Fields defined as data (a schema or config that one shared form renders): { key: 'phone' }, { name: 'email', label: 'Email' }.
    for (const m of text.matchAll(/["']?\b(?:key|id|name|field|fieldName|column|accessor|dataIndex|label|placeholder|type)\b["']?\s*:\s*['"`]([\w -]{2,40})['"`]/g)) add(m[1].replace(/\s+/g, ' ').trim(), path, 'a field the app defines')
    // Record shapes: `phone: string` in a type or interface. A bare "name" alone is too common to count, so it counts only beside another personal field in the same file.
    const shape = [...text.matchAll(/(?:^|[;{,\n])\s*([A-Za-z_]\w*)\??\s*:\s*(?:string|number|Date)\b/g)].map(m => m[1]).filter(k => classify(k))
    if (shape.some(k => classify(k)?.label !== 'name')) for (const k of shape) add(k, path, 'kept in the app\'s records')
    // Records sent to the database: the keys of an object passed to insert/upsert.
    for (const m of text.matchAll(/\.(?:insert|upsert)\(\s*\[?\s*\{([^}]{0,600})\}/g)) {
      for (const k of m[1].matchAll(/(?:^|[,{\s])([A-Za-z_]\w*)\s*:/g)) add(k[1], path, 'saved to the database')
    }
    for (const t of text.matchAll(/\.from\(\s*['"`]([\w.]+)['"`]\s*\)/g)) tables.add(t[1])
    // Columns in schema files.
    if (/\.sql$/i.test(path) || /create\s+table/i.test(text)) {
      for (const tbl of text.matchAll(/create\s+table\s+(?:if\s+not\s+exists\s+)?(?:public\.)?["']?(\w+)["']?\s*\(([\s\S]*?)\n\s*\)\s*;/gi)) {
        tables.add(tbl[1])
        for (const col of tbl[2].split('\n')) {
          const m = /^\s*["']?(\w+)["']?\s+\w+/.exec(col)
          if (!m) continue
          add(m[1], path, `stored in the "${tbl[1]}" table`)
          if (/^(password|passwd|pwd|pass_?hash|password_?hash)$/i.test(m[1]) && tbl[1] !== 'users') passwordColumn = true
        }
      }
    }
  }

  const joined = files.map(([, t]) => t).join('\n')
  const paths = files.map(([p]) => p)
  const services = THIRD_PARTIES.filter(t => t.re.test(joined))
  const hasTrackers = TRACKERS.test(joined)
  const hasPolicy = paths.some(p => /privacy/i.test(p)) || /privacy\s+policy/i.test(joined)
  const hasConsent = /cookie[-_ ]?(banner|consent|notice)|consent[-_ ]?(banner|manager)|accept\s+(all\s+)?cookies/i.test(joined)
  const hasDelete = /delete[-_ ]?(my[-_ ]?)?(account|data)|deleteUser|erase[-_ ]?(my[-_ ]?)?data|request[-_ ]?deletion/i.test(joined)
  const hasExport = /export[-_ ]?(my[-_ ]?)?data|download[-_ ]?(my[-_ ]?)?data|data[-_ ]?export/i.test(joined)
  const policyText = files.filter(([p]) => /privacy/i.test(p)).map(([, t]) => t).join('\n')
  const policyHasContact = /@[\w-]+\.\w+/.test(policyText)
  const storesInDb = tables.size > 0 && /supabase|createClient|\.from\(/i.test(joined)
  const items = [...seen.values()]
  const kinds = new Set(items.map(i => i.kind))

  const findings: Finding[] = []
  const passed: string[] = []
  if (items.length && !hasPolicy) findings.push({ id: 'no-policy', severity: 'high', title: 'You collect personal details but there is no privacy policy', detail: `The project asks for or stores ${items.map(i => i.label).slice(0, 4).join(', ')}${items.length > 4 ? ' and more' : ''}, and no privacy policy page or file was found.`, fix: 'Add a privacy policy that says what you collect, why, who sees it and how long you keep it. WyberAi adds a draft in docs/legal; read it, fix it for your business and link it from the footer.' })
  else if (items.length) passed.push('A privacy policy is present.')
  if (hasPolicy && items.length && !policyHasContact) findings.push({ id: 'policy-no-contact', severity: 'medium', title: 'The privacy policy does not give an email to ask about data', detail: 'No email address was found in the privacy policy text.', fix: 'Say where people can write to see, correct or delete what you hold about them.' })
  if (hasTrackers && !hasConsent) findings.push({ id: 'no-consent', severity: 'medium', title: 'Tracking tools run with no cookie or consent notice', detail: `${services.filter(s => TRACKERS.test(s.re.source) || /Analytics|Pixel|Hotjar/.test(s.name)).map(s => s.name).join(', ') || 'Analytics or ad tools'} load for every visitor and no consent banner was found.`, fix: 'Show a notice and only load these tools after the visitor agrees, if you have visitors in the EU, UK or other places that require it.' })
  else if (hasTrackers) passed.push('A consent notice is present next to the tracking tools.')
  if (kinds.has('sensitive')) findings.push({ id: 'sensitive', severity: 'high', title: 'You collect sensitive personal information', detail: `Fields like ${items.filter(i => i.kind === 'sensitive').map(i => i.label).join(', ')} need extra care and often explicit consent.`, fix: 'Collect only what you truly need, say why, protect it with sign-in and row-level security, and keep it no longer than necessary.' })
  if (kinds.has('identity') || kinds.has('financial')) findings.push({ id: 'identity-financial', severity: 'high', title: 'You collect ID or bank details', detail: `Found: ${items.filter(i => i.kind === 'identity' || i.kind === 'financial').map(i => i.label).join(', ')}.`, fix: 'Do not store card numbers or full government ID numbers yourself. Use a payment provider for cards, and ask for ID only when the law requires it.' })
  if (passwordColumn) findings.push({ id: 'password-column', severity: 'high', title: 'A table has its own password column', detail: 'A "password" column outside the sign-in system usually means passwords are stored by the app itself.', fix: 'Use Supabase sign-in, which stores passwords safely, instead of a password column.' })
  if (storesInDb && items.length && !hasDelete) findings.push({ id: 'no-delete', severity: 'medium', title: 'There is no way in the app to delete a person\'s data', detail: 'No delete-account or erase-my-data feature was found, and the data is kept in a database.', fix: 'Add a delete-my-account action, or at least state in the privacy policy how to ask you to delete data (an email) and how fast you will do it.' })
  else if (hasDelete) passed.push('A way to delete a person\'s data exists.')
  if (storesInDb && items.length && !hasExport) findings.push({ id: 'no-export', severity: 'low', title: 'There is no way to download a person\'s data', detail: 'No export-my-data feature was found.', fix: 'Add a download button, or say in the policy how someone can ask for a copy.' })
  else if (hasExport) passed.push('A way to export a person\'s data exists.')
  const fontsOnly = services.length === 1 && services[0].name === 'Google Fonts'
  if (services.length && !fontsOnly) findings.push({ id: 'third-parties', severity: 'info', title: `${services.length} outside service${services.length === 1 ? '' : 's'} can see your visitors`, detail: services.map(s => `${s.name}: sees ${s.sees}`).join('. ') + '.', fix: 'Name each one in your privacy policy.' })

  const kindWord: Record<Kind, string> = { contact: 'Contact', location: 'Place', identity: 'Identity', financial: 'Money', sensitive: 'Sensitive', tracking: 'Tracking' }
  const md: string[] = ['# Personal data map', '', `Project: ${ctx.name || 'untitled'}. Built from the project\'s code. It shows what the code collects, not what is in your database today.`, '', '## What is collected', '']
  if (items.length) { md.push('| Data | Kind | How | Where in the code |', '|---|---|---|---|'); for (const i of items.sort((a, b) => a.kind.localeCompare(b.kind))) md.push(`| ${i.label} | ${kindWord[i.kind]} | ${[...i.how].join('; ')} | ${[...i.where].slice(0, 3).join(', ')} |`) }
  else md.push('Nothing that looks like personal data was found in forms, saved records or table columns.')
  md.push('', '## Where it is kept', '', tables.size ? `Database tables used: ${[...tables].sort().join(', ')}.` : 'No database tables are used in the code.', '', '## Outside services that see visitors', '')
  md.push(...(services.length ? services.map(s => `- **${s.name}** sees ${s.sees}.`) : ['None found.']))
  md.push('', '## Controls found', '', `- Privacy policy: ${hasPolicy ? 'yes' : 'no'}`, `- Consent notice: ${hasConsent ? 'yes' : 'no'}${hasTrackers ? '' : ' (no tracking tools found)'}`, `- Delete my data: ${hasDelete ? 'yes' : 'no'}`, `- Export my data: ${hasExport ? 'yes' : 'no'}`, '', '_This is a starting map made from your code. It is not legal advice. Have the policy reviewed for the countries you sell in._', '')
  const summary = items.length
    ? `The code collects ${items.length} kind${items.length === 1 ? '' : 's'} of personal data (${items.map(i => i.label).slice(0, 4).join(', ')}${items.length > 4 ? ', …' : ''}), uses ${services.length} outside service${services.length === 1 ? '' : 's'} that can see visitors, and has ${findings.filter(f => f.severity !== 'info').length} thing${findings.filter(f => f.severity !== 'info').length === 1 ? '' : 's'} to fix.`
    : 'No personal data collection was found in the code.'
  return finish('privacy-map', 'Personal data map', summary, findings, passed, [
    'What is in your database today: this reads the code and schema files, not live records.',
    'Whether your privacy policy is legally enough for your countries.',
    'Cookies and trackers added at run time, or by a service you connected outside the code.',
    'What each outside service does with the data it receives.',
  ], { files: { 'docs/wyber/PRIVACY_MAP.md': md.join('\n') } })
}
