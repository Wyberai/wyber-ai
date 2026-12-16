# Monthly UI update

The refreshed site is built so that a monthly update is **one small change, safely checked**, never a rewrite.

## What a month's change can be (pick ONE)

| Kind | What you touch | Typical effort |
|---|---|---|
| **A new skin** (colour, type, corners, wordmark) | one file in `src/styles/skins/`, one line in `src/ui/skin.ts` | an hour |
| **New words or examples** | `src/content/refresh/home.ts` | an hour |
| **One new platform capability** | one block in `src/styles/refresh*.css`, behind `@supports`, plus a row in `capabilities.md` | half a day |
| **One section refresh** | one component in `src/components/refresh/` | a day |

If a month's idea needs more than a day, split it across months. Package upgrades go in their own PR (see "Dependencies").

## The routine (about half a day, first week of the month)

1. `git switch -c ui/YYYY-MM` from the current main.
2. `npm run ui:watch -- --write` writes `docs/ui-monthly/reports/YYYY-MM.md`: what we are behind on, which new browser features this Chrome supports, and that month's reading list. Read the web.dev "New to the web platform" post and the Baseline digest it links.
3. Decide the month's one change (table above). New capabilities come from the "Candidates" list in `capabilities.md`.
4. `npm run ui:snap -- --label before` (dev server running; add `--base http://localhost:3050` if not on 3000).
5. Make the change.
6. `npm run ui:snap -- --label after --against before`. Open the red diff images in `ui-snapshots/after-vs-before/`. Every flagged page must be one you meant to change.
6b. `npm run ui:perf -- --path /refresh` (needs the dev server). It must pass.
7. By eye, in a real browser, scroll `/` (the homepage) once at desktop and once on a phone. The snapshots run with reduced motion, so they check layout and the no-motion fallback; the scroll-driven motion itself is only judged by looking.
8. `npx tsc --noEmit`, then open the PR. Use the preview deployment. Promote to production by hand (WyberAi never auto-promotes).

## Previewing before you ship

Any refreshed page accepts `?skin=<name>`, for example `/about?skin=2027-01-preview`. Nothing is stored, so you can send that link to someone for a look while production stays unchanged.

## Rolling back

Set `ACTIVE_SKIN` in `src/ui/skin.ts` back to the previous name. Old skins stay in the repo.

## Rules that keep this cheap

- **Motion must show a product event.** A movement that does not correspond to something the product really does (typing an idea, a build step, a repair, a security check, going live, taking the code) does not ship.
- **Cinematic means camera behaviour, not film words.** Eased camera moves, focus pulls, a scene opening onto the next. The copy stays plain AI app builder language: no takes, scenes, premieres or productions.
- **Animate transform, opacity and clip-path only.** Never width, height, top or left: they force layout every frame. `npm run ui:perf -- --path /refresh` fails the build if layout shift after a full scroll is 0.1 or more (it caught exactly this once: 1.57 before the fix, 0.002 after).
- **One logo on screen at a time.** The hero carries the big one; the bar's logo arrives after the hero.

- **No hard-coded colours, fonts or corner radii in components.** Use the tokens in `src/styles/refresh-tokens.css`. If a skin needs a new knob, add the token there once.
- **Words live in `src/content/refresh/`**, not in components.
- **Every modern feature sits in `@supports` with a working fallback underneath, and carries a `FEATURE:` comment.** Search for `FEATURE:` to find them all.
- **Keep the reduced-motion and no-support paths working.** The snapshot tool exercises them.
- **Do not mix package upgrades with a UI change.** A broken build must have one suspect.

## Dependencies

`npm run ui:watch` lists what is behind. Upgrade quarterly, or sooner for security. Order that has worked well: patch and minor bumps first (one PR), then majors one at a time, each with `ui:snap` before and after. Next.js ships `next upgrade --ci` which can open scheduled upgrade PRs automatically.

## File map

```
src/styles/refresh-tokens.css     every design value (the default skin) and the rules for adding skins
src/styles/skins/                 one file per skin
src/ui/skin.ts                    which skin is live, and the list of valid ones
src/content/refresh/home.ts       words and data for the home page
src/styles/refresh*.css           component and layout styles (read tokens only)
src/components/refresh/           the components
scripts/ui-watch.mjs              monthly what's-new report
scripts/ui-snap.mjs               before/after screenshots and diff
docs/ui-monthly/capabilities.md   every modern feature in use, its support, its fallback, and candidates
docs/ui-monthly/reports/          one report per month
```
