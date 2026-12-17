// Suggestions for src/lib/design-directions.ts and src/lib/wyber-ui-kit.ts, derived from the corpus aggregates.
// Imported by github-design-corpus-report.mjs. Every number is computed from the corpus (or read from the two
// source files, which are NOT modified); the prose around the numbers is the only hand-written part.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const read = f => fs.readFileSync(path.join(ROOT, 'src', 'lib', f), 'utf8')

export default function suggestions(ctx) {
  const { N, pct, fontRepos, pairRepos, comp, sect, nav, heroRepos, hueCount, themeCount, radiusRepos, tokenNameRepos, withSpacingKeys, darkMode, uiLibs, business, bizN, corpus, A } = ctx
  const dirSrc = read('design-directions.ts')
  const kitSrc = read('wyber-ui-kit.ts')

  // exported names of the kit and the number of directions / their mono fonts and radii
  const kitExports = new Set()
  for (const line of kitSrc.split('\n')) {
    for (const kw of ['export function ', 'export const ']) {
      if (line.startsWith(kw)) kitExports.add(line.slice(kw.length).split(/[^A-Za-z0-9_]/)[0])
    }
  }
  const has = n => kitExports.has(n)
  const nDirections = dirSrc.split("fonts: { display: '").length - 1
  const nDmMono = dirSrc.split("mono: 'DM Mono'").length - 1
  const radii = {}
  for (const part of dirSrc.split("radius: '").slice(1)) { const v = part.split("'")[0]; radii[v] = (radii[v] || 0) + 1 }
  const radiiList = Object.entries(radii).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ×${v}`).join(', ')
  const get = (m, k) => m.get(k) || 0
  const fontN = k => get(fontRepos, k)
  const pairN = (a, b) => get(pairRepos, [a, b].sort().join(' + '))
  const pairable = A.pairable
  const share = (n, d = N) => `${n} of ${d.toLocaleString('en-US')} (${pct(n, d)})`
  const kitHas = names => names.map(n => `${n}: ${has(n) ? 'present' : 'absent'}`).join(', ')
  const withPrimary = A.withPrimary
  const blue = hueCount.get('blue') || 0
  const neutral = hueCount.get('neutral') || 0
  const chromatic = [...hueCount.entries()].filter(([k]) => k !== 'neutral').sort((a, b) => b[1] - a[1])
  const tok = k => get(tokenNameRepos, k)
  const radiusTop = [...radiusRepos.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4)
  const themeToggleUsers = get(comp, 'theme-toggle')
  const nextThemes = get(uiLibs, 'next-themes')
  const heroTotal = A.withHeroVariant
  const heroImg = get(heroRepos, 'image / background'), heroVid = get(heroRepos, 'video'), heroGrad = get(heroRepos, 'gradient / aurora / mesh')
  const heroSplit = get(heroRepos, 'split'), heroMock = get(heroRepos, 'with product mockup')

  const out = []

  out.push({
    title: 'Offer more than one mono face; stop defaulting every direction to DM Mono',
    body: `design-directions.ts gives ${nDmMono} of ${nDirections} directions \`mono: 'DM Mono'\`, but DM Mono appears in only ${share(fontN('dmmono'))} repos, far behind JetBrains Mono, which appears in ${share(fontN('jetbrainsmono'))} repos, Geist Mono in ${share(fontN('geistmono'))}, Source Code Pro in ${share(fontN('sourcecodepro'))}, Roboto Mono in ${share(fontN('robotomono'))}, Fira Code in ${share(fontN('firacode'))}, IBM Plex Mono in ${share(fontN('ibmplexmono'))}. Suggest a per-group mono: JetBrains Mono for the tool/dev directions (\`mono-dev\`, \`dk-instrument\`, the \`app-*\` group), Geist Mono wherever the body face is Geist, IBM Plex Mono for the technical/spec directions, and keep DM Mono only for the warm, human directions.`,
  })

  out.push({
    title: 'Add a sans + serif-display pairing built on Inter or Geist for the editorial and professional directions',
    body: `Among the ${pairable} repos that declare 2 or 3 fonts, the most common pairs are Geist + Geist Mono (${pairN('geist', 'geistmono')}), Inter + JetBrains Mono (${pairN('inter', 'jetbrainsmono')}) and Geist + Inter (${pairN('geist', 'inter')}). The sans + non-mono pairs that show a deliberate display face are small but real: Inter + Newsreader (${pairN('inter', 'newsreader')}), Inter + Merriweather (${pairN('inter', 'merriweather')}), Inter + Space Grotesk (${pairN('inter', 'spacegrotesk')}), Inter + Outfit (${pairN('inter', 'outfit')}), Inter + Poppins (${pairN('inter', 'poppins')}). \`ps-counsel\` and \`ed-brand-world\` already use Newsreader over Hanken Grotesk/Work Sans; add an Inter-body variant (Newsreader display, Inter body) so a prompt that names Inter or a "clean SaaS" feel still gets a serif-led editorial option. Counts are small, so treat this as a variant to try, not a trend.`,
  })

  out.push({
    title: 'Guard against the blue/neutral default primary in generated builds',
    body: `Of ${withPrimary} repos with a parseable \`--primary\`, ${share(neutral, withPrimary)} use a near-neutral primary (black/white/grey, the shadcn default look) and ${share(blue, withPrimary)} use blue; the next chromatic families are ${chromatic.slice(1, 4).map(([k, v]) => `${k} ${v}`).join(', ')}. That is what a default or Claude/GPT-style build converges on. Suggest an unslop/direction check: if a direction has not chosen its primary on purpose (\`DirectionRules\` could carry \`primaryMustBeChosen\`), reject a primary whose hue family is neutral or blue unless the brief or the direction's anchor demands it. Also note the sample is only the ${withPrimary} repos that expose the token in a form the parser could read (hex, hsl, rgb or oklch), not all ${N.toLocaleString('en-US')}.`,
  })

  out.push({
    title: 'Make every direction emit the full semantic token set, including chart and sidebar tokens',
    body: `The most common token names are the shadcn semantic set: primary (${tok('primary')} repos), background (${tok('background')}), foreground (${tok('foreground')}), muted (${tok('muted')}), accent (${tok('accent')}), border (${tok('border')}), ring (${tok('ring')}), destructive (${tok('destructive')}), card (${tok('card')}), popover (${tok('popover')}) and radius (${tok('radius')}); Tailwind v4-style \`color-*\` aliases appear too (color-primary ${tok('color-primary')}). Sidebar tokens (\`sidebar\`: ${tok('sidebar')}, \`sidebar-primary\`: ${tok('sidebar-primary')}) and chart tokens (\`chart-1\`: ${tok('chart-1')}) are present in far fewer repos. Suggest \`Direction.palette\` always emits muted-foreground, destructive, ring, popover and a 5-step chart ramp, plus sidebar tokens for \`surfaces: ['app']\` directions, so SaaS builds do not invent colours ad hoc when they need a chart or sidebar.`,
  })

  out.push({
    title: 'Replace the single --radius per direction with three named radius tiers',
    body: `Directions currently use these radii: ${radiiList}. In the corpus the most common radius values are ${radiusTop.map(([k, v]) => `${k} (${v} repos)`).join(', ')}, and the Tailwind \`borderRadius\` keys lg/md/sm are defined in about ${A.radiusKeys.slice(0, 3).map(([k, v]) => `${k} ${v}`).join(', ')} repos (the shadcn calc ladder). Suggest each direction declares \`radius\` as one of three tiers (sharp ≤0.25rem, standard 0.5rem, soft ≥0.75rem) and the token layer derives sm/md/lg from it the way the corpus's dominant pattern does, so a direction is either deliberately sharp or deliberately soft rather than drifting.`,
  })

  const gaps = ['Select', 'Combobox', 'Pagination', 'Calendar', 'DatePicker', 'Avatar', 'ThemeToggle', 'DataTable', 'Chart']
  const missingGaps = gaps.filter(g => !has(g))
  out.push({
    title: 'Add the form and navigation primitives most repos have and the kit lacks: Select/Combobox, Pagination, Calendar/DatePicker, Avatar',
    body: `Component-name categories in the corpus: select/dropdown ${share(get(comp, 'select/dropdown'))}, pagination/stepper ${share(get(comp, 'pagination/stepper'))}, calendar/date-picker ${share(get(comp, 'calendar'))}, avatar ${share(get(comp, 'avatar'))}. Kit exports checked in wyber-ui-kit.ts: ${kitHas(gaps)}. The kit has AvatarStack, StepperWizard and SearchWithSuggestions, but ${missingGaps.length ? `no ${missingGaps.join(', ')}` : 'all of these exist'}. Write original implementations of the missing ones (do not copy any repo's code), starting with Select/Combobox, which is the most common of the group.`,
  })

  out.push({
    title: 'Add a ThemeToggle and wire it to next-themes-style class switching',
    body: `Dark-mode support shows up in ${share(darkMode)} repos (Tailwind \`darkMode\` or a dark block in parsed CSS); ${share(themeToggleUsers)} have a theme/mode-toggle component; \`next-themes\` is a dependency of ${share(nextThemes)}. Kit exports checked: ThemeToggle ${has('ThemeToggle') ? 'present' : 'absent'}. Among repos with a parseable \`--background\`, ${themeCount.get('light') || 0} default to light and ${themeCount.get('dark') || 0} to dark, so light-first with an optional dark toggle matches the corpus; only the directions in the \`dark\` group should ship dark by default. Add a small original ThemeToggle that flips a \`dark\` class and persists the choice, and make the \`dark\` and \`app\` directions emit both token sets.`,
  })

  out.push({
    title: 'Add local-business sections: Booking/Appointment, Team grid, Contact block, Gallery',
    body: `Section names found in the corpus: gallery/portfolio ${share(get(sect, 'gallery'))}, team ${share(get(sect, 'team'))}, contact ${share(get(sect, 'contact'))}, booking/appointment ${share(get(sect, 'booking / appointment'))}, about ${share(get(sect, 'about'))}. Kit exports checked: TeamGrid ${has('TeamGrid') ? 'present' : 'absent'}, ContactSection ${has('ContactSection') ? 'present' : 'absent'}, BookingForm ${has('BookingForm') ? 'present' : 'absent'}, Gallery ${has('Gallery') ? 'present' : 'absent'} (the kit has LogoCloud, TestimonialWall, PricingCard, NewsletterInline, HoverImageGrid and MasonryGrid). The directions that target clinics, law, restaurants and shops (\`hl-anti-clinical\`, \`ps-counsel\`, \`fb-warm-appetite\`, \`mk-photo-grid\`) all need an appointment/enquiry block and a team or menu section; the kit does not provide one, so builds hand-roll it. Caveat: the corpus is thin on these businesses (healthcare ${bizN('healthcare')}, legal ${bizN('legal')}, restaurant/food ${bizN('restaurant / food')} repos by keyword), so this suggestion rests on the section counts above and on the directions' own \`fits\` lists, not on business-type evidence.`,
  })

  out.push({
    title: 'Add an image/video hero composition and list it ahead of the glow backgrounds',
    body: `Only ${heroTotal} repos have a hero file whose name states a variant, so this is weak evidence. Among them: image/background ${heroImg}, video ${heroVid}, gradient/aurora/mesh ${heroGrad}, split ${heroSplit}; image plus video together are ${heroImg + heroVid} of ${heroTotal} (${pct(heroImg + heroVid, heroTotal)}) versus ${pct(heroGrad, heroTotal)} for gradient/aurora/mesh. Meanwhile \`WYBER_UI_KIT_PRIMARY_BY_TYPE.website\` lists AuroraBackground, MeshGradient, GlowOrbsField and SpotlightSection under "Backgrounds" and HeroOrbit/GradientText under hero, and \`glow\` is a custom shadow key in only ${share(get(A.shadowKeys ? new Map(A.shadowKeys) : new Map(), 'glow'))} repos. Suggest adding a \`HeroMedia\` composition (full-bleed image or video behind the headline, with a contrast scrim) and listing it ahead of the glow backgrounds for directions whose \`rules.heroMedia\` is photo or video; keep the glow set for the directions that already allow it (\`rules.glow\`).`,
  })

  const navKit = ['MegaMenu', 'FloatingDockNav', 'PillTabNav', 'ProgressTabNav', 'CondensingNavbar', 'CommandPalette', 'SidebarNav', 'BottomTabBar', 'Breadcrumbs'].filter(has)
  out.push({
    title: 'Default app builds to Sidebar + Breadcrumbs + mobile menu; keep the exotic navs for directions that ask for them',
    body: `Navigation patterns from file names: top navbar/header ${share(get(nav, 'top navbar / header'))}, sidebar ${share(get(nav, 'sidebar'))}, mobile menu/hamburger ${share(get(nav, 'mobile menu / hamburger'))}, breadcrumbs ${share(get(nav, 'breadcrumbs'))}, command palette ${share(get(nav, 'command palette'))}, bottom tab bar ${share(get(nav, 'bottom tab bar'))}, mega menu ${share(get(nav, 'mega menu'))}. The kit ships ${navKit.length} navigation components (${navKit.join(', ')}). Suggest \`WYBER_UI_KIT_PRIMARY_BY_TYPE.saas\` keeps SidebarNav, Breadcrumbs and CommandPalette first (it already does), that \`webapp\` mobile builds lead with BottomTabBar, and that MegaMenu (the rarest pattern in the corpus) and FloatingDockNav are only offered when a direction or the brief calls for them, so builds stop reaching for the most decorative nav first.`,
  })

  return out
}
