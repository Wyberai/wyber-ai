# Greenhouse Log

Sow, pot on and sell on schedule. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3075 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Plan a sowing back from the date the plants are needed.
- Bench space that cannot be overfilled.
- Germination counts, potting on, losses and sales with a history.
- Jobs due today and a public availability page.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Climate control or sensors, ordering seed, till or card payments. Put it behind HTTPS before using it on the internet.
