# Harrow and Sons Plumbing

Hot water back today if we can: a plumber's website with arrival windows and agreed prices. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3332 and create the owner account. The website is at `/`; the team signs in at `/?admin`. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Requests sorted by urgency.
- Arrival windows that never clash.
- Price agreed before work, again if it changes.
- Rounds for each plumber.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Card payments, maps or gas certification records. Put it behind HTTPS before using it on the internet.
