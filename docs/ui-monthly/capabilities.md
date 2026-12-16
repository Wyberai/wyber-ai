# Platform capabilities in use

Support is as of December 2026 and comes from the sources linked at the bottom. **Re-check a row before relying on it**: Baseline status changes monthly. "Fallback" is what a browser without the feature gets (it must always be usable).

## In use

| Capability | Where | Support | Fallback |
|---|---|---|---|
| Scroll-driven animations (`animation-timeline: view() / scroll() / --named`) | logo landing, 3D journey, device wall, counters, reveals | Chrome 115, Safari 26; Firefox 159 reported (single source, verify) | Static four-card story, plain swipeable row, final counter values |
| Cross-document view transitions (`@view-transition`) | every page change | Chrome, Safari; others ignore it | Normal navigation |
| Popover API + CSS anchor positioning | nav menus | Baseline: Firefox 147 (Jan 2026), Safari 26, Chrome 125 | Popover opens in the top layer without anchoring |
| `@property` typed variables | counters, prompt border, 3D camera (`--sep`, `--hl`) | Baseline 2024 | Values snap instead of animating |
| `@starting-style`, `light-dark()`, `oklch()`, `color-mix()` | menus, all colour | Baseline | None needed |
| Container queries | bento tiles | Baseline 2023 | None needed |
| `field-sizing: content` | prompt box | Baseline newly available, June 2026 | Fixed-height box |
| `<details name>`, `::details-content`, `interpolate-size` | FAQ | Chrome and Safari for the animation | Opens without animating |
| WebGPU compute shader | hero and page-wide particle field | Chrome, Edge, Safari 26, Firefox 141 (Windows) and 145 (Apple silicon) | WebGL2 shader, then plain paper |
| Speculation rules (prefetch) | whole site | Chromium only | Ignored |
| `contrast-color()` **FEATURE** | ink pills | Chrome 147, Baseline newly available 2026 | Fixed paper-coloured text |
| `text-fit` **FEATURE** | about-page email | Chrome 150 | `clamp()` size |
| `flex-wrap: balance` **FEATURE** | chips | Chrome 150 | Normal wrap |

## Candidates (not used yet, in rough order of value)

| Capability | Where it would help | Support note |
|---|---|---|
| Scroll-triggered animations (`timeline-trigger`, `animation-trigger`) | counters and the Build Theatre start when seen, then play on their own clock instead of being scrubbed | Chrome-only so far |
| React 19.3 `<ViewTransition>` + `addTransitionType` | shared-element morphs when the theatre switches app, tabs, route changes in client navigation | stable in React 19.3 (Sept 2026); needs the React bump |
| Element-scoped view transitions (`element.startViewTransition()`) | animate one panel without freezing the page | Chrome 147 |
| `@container scroll-state()` | hide the bar on scroll down, show on scroll up | Chrome 144 |
| `alpha()` | replaces the `color-mix(in srgb, X, transparent)` hairline workaround | Chrome 152 |
| `corner-shape: squircle` / `border-shape` | softer card corners, shaped borders | Chrome |
| Gap decorations (`column-rule` in grid/flex) | footer and bento dividers without extra elements | Chrome 149 |
| `random()` / `sibling-index()` / `if()` | staggers and variation with no inline style variables | Chrome |
| HTML-in-Canvas | draw real DOM (the live app) into the particle shader | Chrome 157, experimental |
| `focusgroup` | arrow-key navigation for the tab-like controls | not yet confirmed |

## Sources

- web.dev "New to the web platform" monthly posts, Baseline monthly digests
- Chrome DevRel, CSS Wrapped 2026 (8 Dec 2026): https://chrome.dev/css-wrapped-2026
- React 19.3: https://react.dev/blog/2026/09/09/react-19-3
- Next.js 16.5: https://nextjs.org/blog/next-16-5
- TypeScript 7.0 (Go-based compiler, July 2026): https://devblogs.microsoft.com/typescript/announcing-typescript-7.0/
