# Cellar Door

Wines chosen by the person pouring. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3134 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Pourer's notes and pairings on every bottle.
- Age checked at order; photo ID recorded at hand-over.
- Member allocations with a limit; case discount.
- A monthly pick by style that avoids repeats.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Card payments, delivery, ID verification services. Check your local alcohol licensing rules before selling. Put it behind HTTPS before using it on the internet.
