# Elderflower Events

Parties that run themselves: an event planners' website with costed plans, checklists and run sheets. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3362 and create the owner account. The website is at `/`; the planners sign in at `/?admin`. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Costed plan against the budget.
- Two planners, two parties a day.
- Checklist counting back from the date.
- Run sheet for the day.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Card payments or ordering from suppliers. Put it behind HTTPS before using it on the internet.
