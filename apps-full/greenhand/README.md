# Greenhand

Tree planting you can point to. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3141 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Each grove with a map position and a limit.
- Trees numbered when the money arrives; certificate.
- Planting days and survival checks, published.
- Never plants or claims more than was paid for.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Card payments, tax relief claims, carbon credits or offset claims. Put it behind HTTPS before using it on the internet.
