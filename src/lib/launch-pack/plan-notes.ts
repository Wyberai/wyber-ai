// What the first build already knows (the brief, the plan, the data model, the copy), written down so the project files say something real on day one
// instead of "not written yet". Deterministic: no model call. Everything here comes from the build's own structured data, never from a guess.
// The project files label it "Planned by WyberAi from your request and the build plan" until the person writes their own.

export interface PlanSummary {
  /** One sentence: what this is and who it is for. */
  purpose: string
  /** The main action a visitor or user takes. */
  goal?: string
  audience?: string
  /** Screens, pages or sections, each with what it is for. */
  parts: Array<{ name: string; purpose: string }>
  /** Records the app keeps, with their fields. */
  things?: Array<{ name: string; fields: string[] }>
  /** Numbers the home screen shows. */
  metrics?: string[]
  design: { direction: string; mode: string; feel?: string; fonts?: string }
  /** Things the prompt asked for that this build does not deliver. */
  notBuilt: string[]
  languages?: string[]
  /** Choices the build made, so the owner can see and change them. */
  decisions: string[]
}

/** Without its own full stop, so a sentence built around it does not end in two. */
const bare = (s: string) => s.replace(/[.\s]+$/, '')
const bullets = (xs: string[]) => xs.map(x => `- ${x}`).join('\n')

export interface PlannedText { purpose: string; design: string; flows: string; acceptance: string; roadmap: string; decisions: string; rules: string }

export function plannedText(p: PlanSummary): PlannedText {
  const purpose = [
    p.purpose,
    p.audience ? `Who it is for: ${bare(p.audience)}.` : '',
    p.goal ? `The main thing a person should be able to do: ${bare(p.goal)}.` : '',
    p.things?.length ? `What it keeps records of:\n${bullets(p.things.map(t => `${t.name} (${t.fields.join(', ')})`))}` : '',
    p.metrics?.length ? `Numbers on the home screen:\n${bullets(p.metrics)}` : '',
    p.notBuilt.length ? `Asked for but not built in this version:\n${bullets(p.notBuilt)}` : '',
  ].filter(Boolean).join('\n\n')

  const design = [
    `Design direction: ${p.design.direction} (${p.design.mode}).`,
    p.design.feel ? `Look and feel: ${p.design.feel}.` : '',
    p.design.fonts ? `Type: ${p.design.fonts}.` : '',
    'Colours and type come from the project’s style file, so every screen changes together when you change it.',
  ].filter(Boolean).join('\n\n')

  const flows = [
    'The parts of the project, in the order a person meets them:',
    bullets(p.parts.map(x => `${x.name}: ${x.purpose}`)),
    p.goal ? `Main path: arrive, understand what this is, then ${bare(p.goal)}.` : '',
  ].filter(Boolean).join('\n\n')

  const acceptance = bullets([
    ...p.parts.map(x => `${x.name} is present and ${x.purpose.charAt(0).toLowerCase()}${x.purpose.slice(1).replace(/\.$/, '')}.`),
    p.goal ? `A person can ${bare(p.goal)} in a few steps without help.` : '',
    ...(p.things ?? []).map(t => `A person can add, change and delete a ${t.name.toLowerCase().replace(/s$/, '')} and the change is still there after reloading.`),
    'It reads well at phone width and at desktop width.',
    'Nothing on it was invented about the real business: names, numbers and claims come from the owner.',
  ].filter(Boolean))

  const roadmap = [
    ...p.notBuilt.map(x => `- [ ] ${x}`),
    '- [ ] Replace sample text and pictures with your own',
    '- [ ] Read the checks in LAUNCH_CHECKLIST.md and SECURITY.md and do the items marked “Yours to do”',
    '- [ ] Share the address with three real people and write down what confuses them',
  ].join('\n')

  const decisions = bullets([...p.decisions, ...(p.languages?.length ? [`Languages offered: ${p.languages.join(', ')}.`] : [])])

  const rules = bullets([
    'Keep the words and facts the owner gave. Never invent names, numbers, awards or reviews.',
    'Change colours and type in the style file, not screen by screen.',
    'Keep one main action on every screen.',
  ])
  return { purpose, design, flows, acceptance, roadmap, decisions, rules }
}

// ── adapters: structural types, so this file depends on none of the spec modules ──────────────────

interface SiteLike {
  brief: { industry: string; goalAction: string; unsupported?: string[]; intent?: string }
  direction: { name: string; mode: string; group?: string }
  look?: { family?: string; fonts?: { display: string; body: string } }
  sections: Array<{ id: string; kind: string; purpose: string; nav?: string }>
  languages?: string[]
  clinicParts?: boolean
}
interface CopyLike { brand: string; hero: { headline: string; sub: string }; seo?: { title: string }; nav?: Record<string, string>; sections?: Record<string, { title?: string; description?: string }> }

export function summaryFromWebsite(spec: SiteLike, copy: CopyLike, prompt: string): PlanSummary {
  return {
    purpose: `${copy.brand}: ${copy.hero.sub}`.replace(/\s+/g, ' ').trim(),
    goal: spec.brief.goalAction,
    parts: spec.sections.map(s => {
      const c = copy.sections?.[s.id]
      const name = s.nav ?? copy.nav?.[s.id] ?? c?.title ?? s.id.charAt(0).toUpperCase() + s.id.slice(1)
      // The page's own words, not the instruction the writer was given.
      return { name, purpose: [c?.title, c?.description].filter(Boolean).join('. ').replace(/\.{2,}/g, '.') || s.purpose }
    }),
    design: { direction: spec.direction.name, mode: spec.direction.mode, feel: spec.look?.family ? `${spec.look.family} colour family, matched to the business` : undefined, fonts: spec.look ? `${spec.look.fonts?.display} for headlines, ${spec.look.fonts?.body} for text` : undefined },
    notBuilt: (spec.brief.unsupported ?? []).map(x => String(x)),
    languages: spec.languages,
    decisions: [
      `The site was planned as a “${spec.brief.intent ?? spec.brief.industry}” site because of: “${prompt.replace(/\s+/g, ' ').slice(0, 140)}”.`,
      `The headline is “${copy.hero.headline.replace(/[.\s]+$/, '')}”.`,
      ...(spec.clinicParts ? ['A treatment finder and a phone booking bar were used because this is a clinic.'] : []),
    ],
  }
}

interface ModelLike { appName: string; tagline: string; homeIntro: string; entities: Array<{ label: string; blurb: string; fields: Array<{ label: string }> }>; metrics: Array<{ label: string }> }
interface DirLike { direction: { name: string; mode: string }; look?: SiteLike['look'] }

export function summaryFromApp(kind: 'webapp' | 'saas' | 'mobile', spec: DirLike, model: ModelLike, prompt: string, extra: { notBuilt?: string[]; plans?: string[] } = {}): PlanSummary {
  const where = kind === 'mobile' ? 'on the phone' : 'in the browser'
  return {
    purpose: `${model.appName}: ${model.tagline}`,
    audience: undefined,
    goal: model.homeIntro,
    parts: [
      { name: 'Home', purpose: 'Shows the numbers that matter today and a way into each list' },
      ...model.entities.map(e => ({ name: e.label, purpose: e.blurb })),
      { name: 'Settings', purpose: 'Sample data, backup and where information is kept' },
    ],
    things: model.entities.map(e => ({ name: e.label, fields: e.fields.map(f => f.label) })),
    metrics: model.metrics.map(m => m.label),
    design: { direction: spec.direction.name, mode: spec.direction.mode, fonts: spec.look ? `${spec.look.fonts?.display} for headlines, ${spec.look.fonts?.body} for text` : undefined },
    notBuilt: extra.notBuilt ?? [],
    decisions: [
      `Records are kept ${where}, so nothing is sent anywhere until you connect a database.`,
      `The app was planned from: “${prompt.replace(/\s+/g, ' ').slice(0, 140)}”.`,
      ...(extra.plans?.length ? [`Plans: ${extra.plans.join(', ')}.`] : []),
    ],
  }
}
