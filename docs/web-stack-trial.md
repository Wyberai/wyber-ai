# New web stack trial (off by default)

## Switch

Set `NEXT_PUBLIC_WEB_STACK_2=on` (read at build time). New web projects then get a `wyber-stack.json` file, and preview, export and publish read it. Projects without the file build as before. Turning the switch off later does not move a marked project back.

## What a marked project gets

React 19.3, Tailwind 4.3, motion 15, lucide-react 1.96, Recharts 3.11, React Router 7.18, and a Wyber UI kit whose dialog, drawer, command palette, toasts, menu, tooltip, tabs, switch, accordion, confirm box and reorder list are built on Radix, cmdk and dnd-kit. Kit names and props are unchanged, so the build prompt is not longer or different.

React Router 8 exists but needs Node 22.22, so this stays on 7.

## Before/after results (25 Dec 2026)

Each request was built once by `claude-sonnet-5-5` with the current production prompt, then the same files were compiled with and without the marker and published to the live builder. **Cost: $2.12** (approved cap $6), plus a few cents for picking the design direction. The harness rebuilds the prompt from the generate route; it does not go through the route itself, so staged builds and auto-repair were not exercised.

| Request | Files | Build cost | Download, old to new | Result |
|---|---|---|---|---|
| Furniture sales dashboard | 9 | $0.45 | 785 to 1,055 KB | Matches |
| Badminton court booking | 9 | $0.55 | 700 to 859 KB | Matches |
| Tailoring job board | 7 | $0.35 | 408 to 563 KB | Matches, drag works on both |
| Property CRM | 11 | $0.44 | 312 to 426 KB | Matches |
| Cafe ordering | 4 | $0.34 | 408 to 627 KB | Matches, an order goes through on both |

Checked: desktop and 375px screenshots of the main screens, the dialogs the sweep could open, Escape, console errors, sideways scrolling, and that the in-editor preview page loads for all ten. Download is uncompressed, on first load.

**Faults in the trial, found and fixed**
- Toasts had lost their icon and gained a coloured outline.
- Under Tailwind 4, `inline-flex` beat `hidden`, so a button meant to be hidden on phones showed up.

**Same on both stacks, so not from the trial**
- The cafe build had a syntax error (a missing semicolon). I added it by hand before comparing. In the product, auto-repair would have to catch it.
- The tailoring board uses HTML5 drag, which often fails on touch screens.
- One confirm box in the CRM did not close on Escape.

**What this says:** with the current prompt, the new stack gives users no visible improvement and a download about a quarter to a half larger. Its value is current libraries underneath. A visible change needs the prompt work (`feat/builder-look`, `ALIVE_PROMPT`).

## With `ALIVE_PROMPT` on the new stack (25 Dec 2026)

The same five requests and design directions, built once each with the `ALIVE_PROMPT` rules (from the `core-prompt` worktree) and published on the new stack. The only wording change: "This is React 18" became "This is React 19". **Cost: $2.46** (stop set at $5). One run each, so treat it as a strong signal, not a measurement.

| App | Cost | Time | First open | Tried | Download |
|---|---|---|---|---|---|
| Furniture | $0.37 | 109 s | Full dashboard | Add an order: month count 9 to 10 | 1,018 KB |
| Badminton | $0.83 | 367 s | Day grid and a 3D view of six courts | Tap a court in 3D, clash refused, booking goes through | 1,544 KB |
| Tailoring | $0.39 | 123 s | Full job board | Drag with mouse and with touch | 609 KB |
| Property CRM | $0.43 | 143 s | 12 contacts with follow-ups | Dialogs and Ctrl K search | 624 KB |
| Cafe | $0.46 | 152 s | Full menu and cart | Order placed | 601 KB |

All five compiled in the preview and published first time. With the current prompt, all of them opened on a setup or welcome screen instead (compare the earlier builds).

Faults seen:
- Prices are in dollars in four of the five (only tailoring uses rupees). The rules ask for a currency setting when the request names no country, but the default is still a guess.
- On a 375px phone, the CRM header button wraps and "New contact" appears twice; the badminton "Sample day" button wraps.

Not tried: edit turns, a connected database, the app's own build route with staged builds and auto-repair.

### Now on this branch, switched off

`ALIVE_PROMPT=on` together with `NEXT_PUBLIC_WEB_STACK_2=on` turns it on. It applies only to a new web app on the new stack, so old projects are untouched. It does not apply to website, SaaS or mobile builds, and the combined prompt is no longer than today's.

Changed after the five builds above:
- The request now carries the owner's country (from their IP address), so prices are in their currency instead of a guessed dollar. A request that names an Indian place still gets rupees. An unknown country says nothing.
- A rule against wrapping button labels and repeating an action on a phone screen.

Checked with three more builds ($1.30, cap $2), each with a different owner country, on desktop and a 375px first screen:

| App | Owner country | Prices shown | Wrapped or repeated buttons |
|---|---|---|---|
| Property CRM | UAE | AED | None |
| Furniture | India | rupees | None |
| Badminton | UK | pounds | None |

The cap stopped the badminton run before the model's closing turn; its files were already written and it published.

Limits:
- It reaches only one-pass builds. Builds that the pipeline splits into stages, and template builds, are not covered (templates are skipped when it is on).
- Builds use more thinking, so they cost more: $0.37 to $0.83 here against $0.34 to $0.55. User credit charges were not changed.

## Unreleased local work

**`feat/builder-look`** (commit 3fe2b31, not pushed, never run with a model)
- New fonts (Bricolage Grotesque, Instrument Sans), palette changes, a "current look" CSS layer (large headline, entry motion, container queries, spring easing).
- Five ready-made app skeletons the model can import.
- The new rules reach only the free-form build path, not template (spec) builds. The skeletons' gradients and orbs clash with the quality rules.
- Does not change library versions.

**`ALIVE_PROMPT=on`** (from the `core-prompt` worktree, now also on this branch)
- New web-app builds only. Cuts contradictions from the current prompt and adds rules for a full first screen, motion that follows actions, drag, one 3D view where there is a real place to show, and money history.
- Three test builds in round 2 passed the checks tried ($0.44 to $0.77, 2.5 to 6 minutes). Edit turns and a connected database were not tried.
- Adds `three` and `@react-three/fiber` 8 to the known packages.
- Its sibling `CORE_PROMPT` switch in the same worktree was no better at twice the cost.

**Overlap with this trial**
- Both touch `src/lib/sanitize-files.ts`. Merging `feat/builder-look` with this trial gives one conflict there, to be resolved by hand.
- `@react-three/fiber` 8 does not work with React 19. The trial now replaces it with 9 for marked projects.
- `feat/builder-look` has not been built or tested together with this trial.

## Limits of the trial

- Only projects started from the editor's starter get the marker. Projects the server creates (templates, MCP, agents) and builds that replace the whole file set stay on the old stack.
- If the editor never saves and the server rescues the build, the marker is lost and the project is on the old stack.
- A model-added package without React 19 support (for example `react-beautiful-dnd`) stops `npm install`.
- Tailwind 4 changed some defaults. None showed in the five apps beyond the fault above, but other apps may differ.
- In the browser preview, one bad `@apply` leaves the page unstyled.
- The existing data table was not replaced with TanStack.
- Not tested: tooltip hover, dark and light toggling, edit turns, a Vercel or Netlify deploy.

## Found along the way, not changed

1. The in-browser fallback preview is broken for all projects (the bundle is wrapped in `try {}` and never mounted).
2. Published apps are built with `--mode development`, so they ship the slower React development build.
3. The live publish builder deletes every `@import` in CSS except `url(...)` ones, including local files. The copy in `~/railway-builder` is out of date.
4. `npm run build` on a downloaded project can fail on type errors in the current kit.
