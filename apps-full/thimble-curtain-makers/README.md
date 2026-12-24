# Thimble Curtain Makers

Lined, weighted and hung: a curtain workroom website with measure visits, fabric working and fittings. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3389 and create the owner account. The website is at `/`; the workroom signs in at `/?admin`. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Measure visits in slots.
- Fabric metres with pattern repeat.
- Quote, deposit and stages.
- Cutting list.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Card payments or fabric stock control. Check the fabric working against your own workroom rules. Put it behind HTTPS before using it on the internet.
