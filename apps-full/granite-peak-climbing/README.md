# Granite Peak Climbing

First rope, first summit of the wall: a climbing wall website with waivers, sessions and passes. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3338 and create the owner account. The website is at `/`; the desk signs in at `/?admin`. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Waiver, with a guardian for under 18s.
- Sessions with age limits and places.
- Belay sign-off before lead climbing.
- Passes and entry at the desk.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Card payments, legal advice on waivers or a safety management system. Put it behind HTTPS before using it on the internet.
