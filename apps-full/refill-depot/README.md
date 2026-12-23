# Refill Depot

Bring a jar, pay by weight. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3157 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Jar weights remembered; contents charged only.
- Bins run down; low and empty flagged.
- Batches and dates, with a recall trace.
- Members, jar rewards and voids.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Scale hardware, certified weights and measures, card processing. Put it behind HTTPS before using it on the internet.
