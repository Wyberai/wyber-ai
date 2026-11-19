# GitHub design corpus — report

Generated 2026-11-19 by `scripts/github-design-corpus.mjs` and `scripts/github-design-corpus-report.mjs`. Data: `corpus.jsonl` (one line per analysed repo), `skipped.jsonl`, `summary.json`. Every number below is computed from those files.

## 1. How many repos

| Stage | Repos |
|---|---|
| Target | 1,000 analysed repos |
| Requested (distinct repos found by the GitHub search API) | 22,453 |
| Licensed and selected for analysis (round-robin across searches, cap 5,500) | 5,500 |
| Skipped (total, with reasons below) | 18,550 |
| Repo file trees fetched | 5,500 |
| **Analysed** (at least one config, style, package or named-component fact extracted) | **3,903** |
| of which with at least one colour/font/theme file parsed | 3,086 |
| of which with component names read from the file tree | 2,407 |

Target of 1,000 analysed repos: **met (3,903)**.

Skip reasons:

| Reason | Repos |
|---|---|
| not selected: analysis cap reached (…) | 9731 |
| no licence declared | 5726 |
| no analysable files found (…) | 1597 |
| licence not clearly permissive for analysis (…) | 1496 |

Analysed repos by star band (GitHub stars at collection time):

| Stars | Repos | Share |
|---|---|---|
| 20–49 | 214 | 5.5% |
| 50–199 | 772 | 19.8% |
| 200–999 | 1412 | 36.2% |
| 1,000+ | 1505 | 38.6% |

Licences of the analysed repos: MIT 2942, Apache-2.0 376, AGPL-3.0 215, GPL-3.0 168, CC0-1.0 42, BSD-3-Clause 39, GPL-2.0 23, MPL-2.0 17, ISC 15, LGPL-3.0 11, CC-BY-4.0 9, Unlicense 8.

## 2. How the data was collected

- Source: GitHub REST API (search + git trees) with an authenticated token, plus `raw.githubusercontent.com` for small files. Searches were topic queries (design-system, tailwindcss, shadcn, ui-kit, landing-page, nextjs, react-native, expo, admin-dashboard, saas, ecommerce, portfolio, restaurant, clinic, healthcare, law-firm, fintech and others) and keyword queries (dental clinic, law firm, restaurant, ecommerce, fintech dashboard, portfolio, SaaS landing page, hospital, real estate, agency, banking app, food delivery, booking, medical app), each split into four star bands (20–49, 50–199, 200–999, 1,000+) and read to at most three pages of 100 results, public, not forks, not archived, pushed after 1 Jan 2022.
- Collection runs that hit the network: run 1: 14,102 requests in about 19 min; run 2: 18,772 requests in about 26 min; run 3: 14,361 requests in about 51 min. Runs 1 and 2 used earlier settings (a candidate cap that stopped collection inside the first few topics); run 3 read every query, and everything cached by runs 1 and 2 was reused. Latest run: 0 network requests, 25,892 cache hits (a pure re-run from cache that reproduced the same corpus.jsonl byte for byte).
- Selection: the search pool was larger than the analysis cap, so licensed candidates were taken round-robin across the searches (highest stars first within each search) until 5,500 were selected; the rest are listed in skipped.jsonl as "not selected". This tilts the analysed set toward higher-star repos (see the star-band table).
- Search rate limit (30 requests/minute) respected with a 2.3 s gap; every API and file response is cached on disk (`.cache/github-design-corpus/`, git-ignored), so a re-run makes no network calls.
- Per repo, only small files were read: `package.json`, tailwind config, shadcn `components.json`, up to four global/theme CSS files, up to three theme/token/colour files, the top 3,000 characters of the README, and Next.js layout files (for font names only; the layout file itself is not stored). Repo file trees were reduced to file names before caching.
- **No component source code was copied or stored.** Component categories come from file and folder *names* only.
- Licence policy: repos with no declared licence, or an SPDX id of NOASSERTION/OTHER, or a non-commercial/no-derivatives/source-available licence (BUSL, Elastic, SSPL, CC-BY-NC, CC-BY-ND, PolyForm, Commons Clause) were skipped. What is kept is aggregate facts (token names, font names, counts), not code.

## 3. Findings

All shares are of the 3,903 analysed repos unless a different denominator is stated.

### 3.1 Fonts

1,670 repos (42.8%) had at least one detectable non-system font (from next/font, Google Fonts links, CSS `font-family`, Tailwind `fontFamily`, `@fontsource` packages). System-font stacks that start with system-ui, -apple-system, Segoe UI, Helvetica, Arial and similar were not counted as fonts.

Most common individual fonts (share of all analysed repos):

| Font | Repos | Share |
|---|---|---|
| Inter | 544 | 13.9% |
| Geist | 239 | 6.1% |
| JetBrains Mono | 186 | 4.8% |
| Geist Mono | 147 | 3.8% |
| Poppins | 93 | 2.4% |
| Source Code Pro | 86 | 2.2% |
| Roboto | 81 | 2.1% |
| Open Sans | 65 | 1.7% |
| Montserrat | 46 | 1.2% |
| DM Sans | 45 | 1.2% |
| Space Grotesk | 42 | 1.1% |
| IBM Plex Mono | 40 | 1.0% |
| Outfit | 36 | 0.9% |
| IBM Plex Sans | 34 | 0.9% |
| Plus Jakarta Sans | 31 | 0.8% |

Most common font pairings (unordered; counted only for the 662 repos that declare exactly 2 or 3 distinct fonts):

| Pairing | Repos | Share of 662 |
|---|---|---|
| Geist + Geist Mono | 90 | 13.6% |
| Inter + JetBrains Mono | 77 | 11.6% |
| Geist + Inter | 20 | 3.0% |
| Geist Mono + Inter | 15 | 2.3% |
| JetBrains Mono + Space Grotesk | 10 | 1.5% |
| Geist + JetBrains Mono | 9 | 1.4% |
| Inter + Source Code Pro | 9 | 1.4% |
| DM Sans + JetBrains Mono | 8 | 1.2% |
| IBM Plex Mono + IBM Plex Sans | 8 | 1.2% |
| Geist Mono + GeistSans | 7 | 1.1% |
| IBM Plex Mono + Inter | 7 | 1.1% |
| Inter + Roboto Mono | 7 | 1.1% |

Pairings that do not include a monospace/code font:

| Pairing | Repos | Share of 662 |
|---|---|---|
| Geist + Inter | 20 | 3.0% |
| Inter + Newsreader | 6 | 0.9% |
| Inter + Plus Jakarta Sans | 6 | 0.9% |
| Open Sans + Raleway | 6 | 0.9% |
| Montserrat + Poppins | 5 | 0.8% |
| Bricolage Grotesque + Inter | 4 | 0.6% |
| DM Sans + Inter | 4 | 0.6% |
| Inter + Open Sans | 4 | 0.6% |
| Inter + Playfair Display | 4 | 0.6% |
| Inter + Space Grotesk | 4 | 0.6% |

### 3.2 Colour

- 299 repos (7.7%) define a parseable `--primary` (or `--color-primary`) token. Their primary hue family: neutral 109 (36.5%), blue 88 (29.4%), orange 25 (8.4%), violet 24 (8.0%), green 19 (6.4%), teal 18 (6.0%), red 12 (4.0%), pink 3 (1.0%), yellow 1 (0.3%). "neutral" means very low saturation, or very dark/light with low saturation, so black/white/grey primaries land there.
- 191 repos define a parseable `--background`; default theme: light 172 (90.1%), dark 19 (9.9%).
- 234 repos (6.0%) define the shadcn-style core token set (background, foreground, primary, muted, accent).
- 1,131 repos (29.0%) show a dark-mode mechanism (Tailwind `darkMode` or a `.dark` / `prefers-color-scheme: dark` block in the parsed CSS).
- Median number of colour custom properties per repo (repos with at least one): 19.

Most common hex values in design files (up to 8 per repo; includes framework default values):

| Hex | Repos | Share |
|---|---|---|
| #ffffff | 1209 | 31.0% |
| #000000 | 435 | 11.1% |
| #333333 | 148 | 3.8% |
| #cccccc | 102 | 2.6% |
| #fafafa | 99 | 2.5% |
| #eeeeee | 90 | 2.3% |
| #f5f5f5 | 83 | 2.1% |
| #dddddd | 70 | 1.8% |
| #999999 | 68 | 1.7% |
| #222222 | 63 | 1.6% |
| #666666 | 62 | 1.6% |
| #2563eb | 59 | 1.5% |

Most common CSS custom-property (token) names:

| Token | Repos | Share |
|---|---|---|
| accent | 353 | 9.0% |
| border | 330 | 8.5% |
| muted | 314 | 8.0% |
| primary | 267 | 6.8% |
| radius | 250 | 6.4% |
| card | 237 | 6.1% |
| color-primary | 237 | 6.1% |
| background | 232 | 5.9% |
| secondary | 220 | 5.6% |
| foreground | 219 | 5.6% |
| font-sans | 216 | 5.5% |
| font-mono | 211 | 5.4% |
| muted-foreground | 207 | 5.3% |
| primary-foreground | 205 | 5.3% |
| card-foreground | 204 | 5.2% |
| popover | 200 | 5.1% |
| popover-foreground | 198 | 5.1% |
| destructive | 194 | 5.0% |
| accent-foreground | 191 | 4.9% |
| secondary-foreground | 191 | 4.9% |
| color-accent | 189 | 4.8% |
| ring | 185 | 4.7% |
| input | 183 | 4.7% |
| radius-sm | 181 | 4.6% |
| radius-lg | 179 | 4.6% |

Most common Tailwind colour keys (`theme.colors` / `extend.colors`):

| Colour key | Repos | Share |
|---|---|---|
| primary | 329 | 8.4% |
| background | 268 | 6.9% |
| secondary | 262 | 6.7% |
| accent | 257 | 6.6% |
| foreground | 253 | 6.5% |
| border | 252 | 6.5% |
| muted | 249 | 6.4% |
| card | 228 | 5.8% |
| destructive | 226 | 5.8% |
| ring | 226 | 5.8% |
| input | 225 | 5.8% |
| popover | 223 | 5.7% |
| gray | 64 | 1.6% |
| sidebar | 47 | 1.2% |
| success | 47 | 1.2% |

### 3.3 Radius, spacing and shadow scales

- 621 repos (15.9%) expose at least one radius value (CSS `--radius*`, Tailwind `borderRadius` or theme file). Most common values: 0.5rem (166), 8px (120), 6px (105), 0.625rem (102), 4px (102), 12px (89), 10px (87), 0.75rem (72).
- Tailwind `borderRadius` keys most used: sm (248), lg (247), md (245), xl (49), full (21), 2xl (19), none (17), 3xl (15).
- 65 repos (1.7%) override the Tailwind spacing scale. Keys most used: 6 (16), 1 (15), 10 (15), 2 (15), 20 (15), 3 (15), 4 (15), 0 (14), 12 (14), 16 (14).
- 109 repos (2.8%) define custom `boxShadow` keys. Most used: sm (25), md (21), lg (20), xl (16), 2xl (15), glow (13), card (12), none (12).

### 3.4 Component categories (from file/folder names under components/, ui/, sections/, screens/, layouts/, blocks/)

2,407 repos had at least one named component file; shares below use all 3,903 analysed repos as denominator.

| UI component category | Repos | Share |
|---|---|---|
| button | 1580 | 40.5% |
| card | 1436 | 36.8% |
| select/dropdown | 1290 | 33.1% |
| modal/dialog | 1284 | 32.9% |
| input | 1258 | 32.2% |
| checkbox/switch/radio | 1235 | 31.6% |
| search/command | 1108 | 28.4% |
| skeleton/loader | 1103 | 28.3% |
| badge | 1096 | 28.1% |
| tabs | 1032 | 26.4% |
| toast/notification | 975 | 25.0% |
| form | 970 | 24.9% |
| table | 960 | 24.6% |
| tooltip | 817 | 20.9% |
| drawer/sheet | 816 | 20.9% |
| pagination/stepper | 782 | 20.0% |
| avatar | 752 | 19.3% |
| accordion | 727 | 18.6% |
| empty-state | 725 | 18.6% |
| progress/meter | 719 | 18.4% |
| carousel | 665 | 17.0% |
| chat/message | 599 | 15.3% |
| chart | 589 | 15.1% |
| breadcrumb | 534 | 13.7% |
| calendar | 532 | 13.6% |

### 3.5 Layout patterns (inferred from file names only)

Navigation:

| Navigation pattern | Repos | Share |
|---|---|---|
| top navbar / header | 1683 | 43.1% |
| footer | 1191 | 30.5% |
| sidebar | 915 | 23.4% |
| mobile menu / hamburger | 910 | 23.3% |
| breadcrumbs | 534 | 13.7% |
| command palette | 206 | 5.3% |
| bottom tab bar | 203 | 5.2% |
| mega menu | 17 | 0.4% |

Landing-page sections:

| Section | Repos | Share |
|---|---|---|
| hero | 596 | 15.3% |
| features | 404 | 10.4% |
| stats | 392 | 10.0% |
| gallery | 377 | 9.7% |
| testimonials | 350 | 9.0% |
| timeline / process | 345 | 8.8% |
| products / catalog grid | 319 | 8.2% |
| pricing | 291 | 7.5% |
| blog / posts | 261 | 6.7% |
| team | 254 | 6.5% |
| about | 244 | 6.3% |
| cta | 241 | 6.2% |
| contact | 240 | 6.1% |
| faq | 197 | 5.0% |
| logo cloud / clients | 143 | 3.7% |
| booking / appointment | 142 | 3.6% |
| newsletter | 129 | 3.3% |
| integrations | 117 | 3.0% |
| bento grid | 63 | 1.6% |

Hero: 596 repos (15.3%) have a file or folder named hero. Of those named with a recognisable variant (66 repos):

| Hero variant | Repos | Share |
|---|---|---|
| image / background | 28 | 0.7% |
| video | 21 | 0.5% |
| gradient / aurora / mesh | 8 | 0.2% |
| 3d / animated | 6 | 0.2% |
| with form / search | 6 | 0.2% |
| with product mockup | 5 | 0.1% |
| centered | 4 | 0.1% |
| split | 3 | 0.1% |

App layouts / screens:

| App layout | Repos | Share |
|---|---|---|
| settings page | 568 | 14.6% |
| auth / login / sign-up | 553 | 14.2% |
| detail screen / page | 550 | 14.1% |
| profile page | 360 | 9.2% |
| checkout / cart | 172 | 4.4% |
| feed / list | 155 | 4.0% |
| kanban / board | 143 | 3.7% |
| onboarding | 125 | 3.2% |
| dashboard shell | 113 | 2.9% |

### 3.6 Stack signals (from package.json)

- Frameworks: vite 1040, next 921, react 539, vue 339, astro 239, react-native 224, svelte 216, expo 142.
- Tailwind: v4 857, v3 626, config-only 97, v2 21.
- shadcn `components.json` present: 442 repos; style: new-york 207, default 119, base-nova 45, radix-nova 16; base colour: neutral 258, slate 88, zinc 75, stone 11, gray 7, n/a 2.
- UI / motion libraries: tailwindcss 1545, lucide 718, shadcn-style (cva+clsx+tailwind-merge) 623, framer-motion 591, radix-ui 499, next-themes 466, react-icons 283, recharts 258, emotion 257, storybook 253, expo 142, three/r3f 127, styled-components 126, react-native-reanimated 123.

### 3.7 Business types (keyword match on repo name, description and topics)

| Type | Repos | Share |
|---|---|---|
| unclassified | 1273 | 32.6% |
| design system / ui library | 925 | 23.7% |
| saas / dashboard | 682 | 17.5% |
| portfolio | 320 | 8.2% |
| ai / chat | 278 | 7.1% |
| blog | 270 | 6.9% |
| agency / startup landing | 213 | 5.5% |
| e-commerce | 191 | 4.9% |
| fintech / finance | 153 | 3.9% |
| healthcare | 84 | 2.2% |
| real estate / travel | 77 | 2.0% |
| education | 71 | 1.8% |
| restaurant / food | 59 | 1.5% |
| legal | 12 | 0.3% |

A repo can match several types. "unclassified" means no keyword matched.

### 3.8 Which searches found the analysed repos

A repo is listed under every query that returned it, so shares add up to more than 100%. Top 15 queries by analysed repos:

| Search (topic: or kw:) | Repos | Share |
|---|---|---|
| topic:tailwindcss | 432 | 11.1% |
| topic:nextjs | 354 | 9.1% |
| topic:shadcn-ui | 307 | 7.9% |
| topic:design-system | 251 | 6.4% |
| topic:ui-components | 235 | 6.0% |
| topic:react-native | 217 | 5.6% |
| topic:portfolio | 216 | 5.5% |
| topic:dashboard | 213 | 5.5% |
| kw:portfolio template | 211 | 5.4% |
| topic:template | 195 | 5.0% |
| topic:vue | 188 | 4.8% |
| topic:component-library | 187 | 4.8% |
| topic:shadcn | 179 | 4.6% |
| kw:saas landing page | 178 | 4.6% |
| topic:astro | 163 | 4.2% |

54 distinct topic/keyword searches contributed at least one analysed repo.

## 4. Ten specific suggestions for WyberAi

These are suggestions only. `src/lib/design-directions.ts` and `src/lib/wyber-ui-kit.ts` were NOT edited. Each cites the corpus numbers it rests on; no third-party code was used or is proposed to be copied.

1. **Offer more than one mono face; stop defaulting every direction to DM Mono** — design-directions.ts gives 28 of 31 directions `mono: 'DM Mono'`, but DM Mono appears in only 4 of 3,903 (0.1%) repos, far behind JetBrains Mono, which appears in 186 of 3,903 (4.8%) repos, Geist Mono in 147 of 3,903 (3.8%), Source Code Pro in 86 of 3,903 (2.2%), Roboto Mono in 25 of 3,903 (0.6%), Fira Code in 28 of 3,903 (0.7%), IBM Plex Mono in 40 of 3,903 (1.0%). Suggest a per-group mono: JetBrains Mono for the tool/dev directions (`mono-dev`, `dk-instrument`, the `app-*` group), Geist Mono wherever the body face is Geist, IBM Plex Mono for the technical/spec directions, and keep DM Mono only for the warm, human directions.
2. **Add a sans + serif-display pairing built on Inter or Geist for the editorial and professional directions** — Among the 662 repos that declare 2 or 3 fonts, the most common pairs are Geist + Geist Mono (90), Inter + JetBrains Mono (77) and Geist + Inter (20). The sans + non-mono pairs that show a deliberate display face are small but real: Inter + Newsreader (6), Inter + Merriweather (1), Inter + Space Grotesk (4), Inter + Outfit (3), Inter + Poppins (2). `ps-counsel` and `ed-brand-world` already use Newsreader over Hanken Grotesk/Work Sans; add an Inter-body variant (Newsreader display, Inter body) so a prompt that names Inter or a "clean SaaS" feel still gets a serif-led editorial option. Counts are small, so treat this as a variant to try, not a trend.
3. **Guard against the blue/neutral default primary in generated builds** — Of 299 repos with a parseable `--primary`, 109 of 299 (36.5%) use a near-neutral primary (black/white/grey, the shadcn default look) and 88 of 299 (29.4%) use blue; the next chromatic families are orange 25, violet 24, green 19. That is what a default or Claude/GPT-style build converges on. Suggest an unslop/direction check: if a direction has not chosen its primary on purpose (`DirectionRules` could carry `primaryMustBeChosen`), reject a primary whose hue family is neutral or blue unless the brief or the direction's anchor demands it. Also note the sample is only the 299 repos that expose the token in a form the parser could read (hex, hsl, rgb or oklch), not all 3,903.
4. **Make every direction emit the full semantic token set, including chart and sidebar tokens** — The most common token names are the shadcn semantic set: primary (267 repos), background (232), foreground (219), muted (314), accent (353), border (330), ring (185), destructive (194), card (237), popover (200) and radius (250); Tailwind v4-style `color-*` aliases appear too (color-primary 237). Sidebar tokens (`sidebar`: 71, `sidebar-primary`: 74) and chart tokens (`chart-1`: 104) are present in far fewer repos. Suggest `Direction.palette` always emits muted-foreground, destructive, ring, popover and a 5-step chart ramp, plus sidebar tokens for `surfaces: ['app']` directions, so SaaS builds do not invent colours ad hoc when they need a chart or sidebar.
5. **Replace the single --radius per direction with three named radius tiers** — Directions currently use these radii: 0.5rem ×8, 0rem ×6, 0.25rem ×5, 1.25rem ×3, 999px ×3, 0.75rem ×2, 0.375rem ×1, 0.625rem ×1, 1.5rem ×1, 0.125rem ×1. In the corpus the most common radius values are 0.5rem (166 repos), 8px (120 repos), 6px (105 repos), 4px (102 repos), and the Tailwind `borderRadius` keys lg/md/sm are defined in about sm 248, lg 247, md 245 repos (the shadcn calc ladder). Suggest each direction declares `radius` as one of three tiers (sharp ≤0.25rem, standard 0.5rem, soft ≥0.75rem) and the token layer derives sm/md/lg from it the way the corpus's dominant pattern does, so a direction is either deliberately sharp or deliberately soft rather than drifting.
6. **Add the form and navigation primitives most repos have and the kit lacks: Select/Combobox, Pagination, Calendar/DatePicker, Avatar** — Component-name categories in the corpus: select/dropdown 1290 of 3,903 (33.1%), pagination/stepper 782 of 3,903 (20.0%), calendar/date-picker 532 of 3,903 (13.6%), avatar 752 of 3,903 (19.3%). Kit exports checked in wyber-ui-kit.ts: Select: absent, Combobox: absent, Pagination: absent, Calendar: absent, DatePicker: absent, Avatar: absent, ThemeToggle: absent, DataTable: absent, Chart: absent. The kit has AvatarStack, StepperWizard and SearchWithSuggestions, but no Select, Combobox, Pagination, Calendar, DatePicker, Avatar, ThemeToggle, DataTable, Chart. Write original implementations of the missing ones (do not copy any repo's code), starting with Select/Combobox, which is the most common of the group.
7. **Add a ThemeToggle and wire it to next-themes-style class switching** — Dark-mode support shows up in 1131 of 3,903 (29.0%) repos (Tailwind `darkMode` or a dark block in parsed CSS); 468 of 3,903 (12.0%) have a theme/mode-toggle component; `next-themes` is a dependency of 466 of 3,903 (11.9%). Kit exports checked: ThemeToggle absent. Among repos with a parseable `--background`, 172 default to light and 19 to dark, so light-first with an optional dark toggle matches the corpus; only the directions in the `dark` group should ship dark by default. Add a small original ThemeToggle that flips a `dark` class and persists the choice, and make the `dark` and `app` directions emit both token sets.
8. **Add local-business sections: Booking/Appointment, Team grid, Contact block, Gallery** — Section names found in the corpus: gallery/portfolio 377 of 3,903 (9.7%), team 254 of 3,903 (6.5%), contact 240 of 3,903 (6.1%), booking/appointment 142 of 3,903 (3.6%), about 244 of 3,903 (6.3%). Kit exports checked: TeamGrid absent, ContactSection absent, BookingForm absent, Gallery absent (the kit has LogoCloud, TestimonialWall, PricingCard, NewsletterInline, HoverImageGrid and MasonryGrid). The directions that target clinics, law, restaurants and shops (`hl-anti-clinical`, `ps-counsel`, `fb-warm-appetite`, `mk-photo-grid`) all need an appointment/enquiry block and a team or menu section; the kit does not provide one, so builds hand-roll it. Caveat: the corpus is thin on these businesses (healthcare 84, legal 12, restaurant/food 59 repos by keyword), so this suggestion rests on the section counts above and on the directions' own `fits` lists, not on business-type evidence.
9. **Add an image/video hero composition and list it ahead of the glow backgrounds** — Only 66 repos have a hero file whose name states a variant, so this is weak evidence. Among them: image/background 28, video 21, gradient/aurora/mesh 8, split 3; image plus video together are 49 of 66 (74.2%) versus 12.1% for gradient/aurora/mesh. Meanwhile `WYBER_UI_KIT_PRIMARY_BY_TYPE.website` lists AuroraBackground, MeshGradient, GlowOrbsField and SpotlightSection under "Backgrounds" and HeroOrbit/GradientText under hero, and `glow` is a custom shadow key in only 13 of 3,903 (0.3%) repos. Suggest adding a `HeroMedia` composition (full-bleed image or video behind the headline, with a contrast scrim) and listing it ahead of the glow backgrounds for directions whose `rules.heroMedia` is photo or video; keep the glow set for the directions that already allow it (`rules.glow`).
10. **Default app builds to Sidebar + Breadcrumbs + mobile menu; keep the exotic navs for directions that ask for them** — Navigation patterns from file names: top navbar/header 1683 of 3,903 (43.1%), sidebar 915 of 3,903 (23.4%), mobile menu/hamburger 910 of 3,903 (23.3%), breadcrumbs 534 of 3,903 (13.7%), command palette 206 of 3,903 (5.3%), bottom tab bar 203 of 3,903 (5.2%), mega menu 17 of 3,903 (0.4%). The kit ships 9 navigation components (MegaMenu, FloatingDockNav, PillTabNav, ProgressTabNav, CondensingNavbar, CommandPalette, SidebarNav, BottomTabBar, Breadcrumbs). Suggest `WYBER_UI_KIT_PRIMARY_BY_TYPE.saas` keeps SidebarNav, Breadcrumbs and CommandPalette first (it already does), that `webapp` mobile builds lead with BottomTabBar, and that MegaMenu (the rarest pattern in the corpus) and FloatingDockNav are only offered when a direction or the brief calls for them, so builds stop reaching for the most decorative nav first.

## 5. What was NOT done

- No code analysis: component source was never read or stored. Component and layout findings come from file and folder names, so they show what exists, not how it looks or whether it is good.
- No visual rendering, screenshots or rankings of how good any design is. Star counts are popularity, not design quality.
- Palettes are token values found in config/CSS only. Repos that set colours inside component code, Sass partials not matching the file-name filter, or CSS-in-JS were under-counted. Hex counts include framework defaults (for example Tailwind's own palette) and therefore overstate those colours.
- Font detection reads config, CSS and Next.js layout files only; fonts set elsewhere are missed. A stack starting with a system font was treated as "no font".
- Only the first definition of each CSS variable was used (normally the light theme). Dark-theme palettes were not extracted.
- 497 analysed repos contributed only package.json facts (no style, font or component-name data); the 'analysed' count includes them, and the two subset counts in section 1 show the stricter numbers.
- Licence information is GitHub's detected SPDX id from the search API; licence files were not read or verified by hand.
- 9,731 licensed candidates were found but not analysed because of the 5,500 analysis cap.
- Business type is a keyword guess from the repo name, description and topics, not a verified classification. 32.6% of repos matched no keyword.
- Layout pattern counts depend on naming conventions; a repo with a hero folder named `top-banner` is invisible to this analysis.
- GraphQL was not used (REST only). Only the default branch of each repo was read, at collection time (2026-11-19). Monorepo `package.json` files were read to depth 3 only.
- 5 analysed repos had a truncated GitHub file tree (very large repos); their component counts are partial.
- The search API returns at most 1,000 results per query, so the candidate pool is a large sample of design-forward public repos, not all of GitHub. The corpus is therefore not a statistically random sample of GitHub.
- No claim is made about repos beyond the 3,903 listed in `corpus.jsonl`.

## 6. Sentence the founder may print

> WyberAi analysed 3,903 public, open-licensed GitHub repositories (design tokens, fonts and component names) to study how modern web and mobile interfaces are built.

Do not print "our design system is built from these repos" or "learned from" claims until the suggestions in section 4 are actually implemented in design-directions.ts and wyber-ui-kit.ts; today the corpus is evidence and a to-do list, not yet shipped design-system content. The sentence above says only what was done.
