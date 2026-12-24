# New web stack trial (off by default)

## Switch

Set `NEXT_PUBLIC_WEB_STACK_2=on` (read at build time). New web projects then get a `wyber-stack.json` file, and preview, export and publish read it. Projects without the file build as before. Turning the switch off later does not move a marked project back.

## What a marked project gets

React 19.3, Tailwind 4.3, motion 15, lucide-react 1.96, Recharts 3.11, React Router 7.18, and a Wyber UI kit whose dialog, drawer, command palette, toasts, menu, tooltip, tabs, switch, accordion, confirm box and reorder list are built on Radix, cmdk and dnd-kit. Kit names and props are unchanged, so the build prompt is not longer or different.

React Router 8 exists but needs Node 22.22, so this stays on 7.

## Before/after plan (needs your OK before any spend)

Because the prompt is the same on both stacks, each request is built **once** by the model, then the same files are compiled twice: without the marker (before) and with it (after). This isolates the stack and halves the cost.

| # | Request | What it exercises |
|---|---|---|
| 1 | A sales dashboard for a small furniture shop: revenue by month, top products, recent orders, add an order. | Charts, dialog, toasts |
| 2 | Court booking for a badminton centre: today's slots, book, reschedule, cancel, take payment. | Drawer, confirm box, menus |
| 3 | A job board for a tailoring workshop: drag orders from Cutting to Stitching to Ready. | Drag and drop, motion |
| 4 | A CRM for a property agent: searchable contact list, filters, notes, follow-up dates, a quick search palette. | Table, command palette, tabs |
| 5 | A food ordering app for a cafe: menu, cart, checkout, order status, settings. | Router, switch, accordion, brand icons |

For each pair: does it build and publish; screenshots at desktop and 375px; open every dialog, drawer and menu; console errors; page size and load.

**Estimated API cost: about $2.50 to $5 for the 5 builds (cap $6).** Based on measured first builds of $0.44 to $1.04 with the current and `ALIVE_PROMPT` prompts (Dec 22). Not included: fixing rounds or edit turns (roughly $0.20 to $0.50 each, not measured on this stack). Run locally, since preview deployments have no Anthropic key.

Expect a small visible difference. The stack changes libraries and how components behave, not what the model decides to draw. The look is what `feat/builder-look` and `ALIVE_PROMPT` change.

## Unreleased local work

**`feat/builder-look`** (commit 3fe2b31, not pushed, never run with a model)
- New fonts (Bricolage Grotesque, Instrument Sans), palette changes, a "current look" CSS layer (large headline, entry motion, container queries, spring easing).
- Five ready-made app skeletons the model can import.
- The new rules reach only the free-form build path, not template (spec) builds. The skeletons' gradients and orbs clash with the quality rules.
- Does not change library versions.

**`ALIVE_PROMPT=on`** (`core-prompt` worktree, uncommitted)
- New web-app builds only. Cuts contradictions from the current prompt and adds rules for a full first screen, motion that follows actions, drag, one 3D view where there is a real place to show, and money history.
- Three test builds in round 2 passed the checks tried ($0.44 to $0.77, 2.5 to 6 minutes). Edit turns and a connected database were not tried.
- Adds `three` and `@react-three/fiber` 8 to the known packages.
- Its sibling `CORE_PROMPT` switch in the same worktree was no better at twice the cost.

**Overlap with this trial**
- Both touch `src/lib/sanitize-files.ts`. Merging `feat/builder-look` with this trial gives one conflict there, to be resolved by hand.
- `@react-three/fiber` 8 does not work with React 19. The trial now replaces it with 9 for marked projects.
- The `ALIVE_PROMPT` text says "This is React 18" and needs rewording for marked projects.
- Neither has been built or tested together with this trial.

## Limits of the trial

- Only projects started from the editor's starter get the marker. Projects the server creates (templates, MCP, agents) and builds that replace the whole file set stay on the old stack.
- If the editor never saves and the server rescues the build, the marker is lost and the project is on the old stack.
- A model-added package without React 19 support (for example `react-beautiful-dnd`) stops `npm install`.
- Tailwind 4 changed some shadow, ring and radius sizes, so pages can look slightly different.
- In the browser preview, one bad `@apply` leaves the page unstyled.
- The existing data table was not replaced with TanStack.
- Not tested: a real model-generated app, tooltip hover, dark and light toggling, edit turns, a Vercel or Netlify deploy.

## Found along the way, not changed

1. The in-browser fallback preview is broken for all projects (the bundle is wrapped in `try {}` and never mounted).
2. Published apps are built with `--mode development`, so they ship the slower React development build.
3. The live publish builder deletes every `@import` in CSS except `url(...)` ones, including local files. The copy in `~/railway-builder` is out of date.
4. `npm run build` on a downloaded project can fail on type errors in the current kit.
