# Sipcart

A small roaster's shop and roast log. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3113 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Green bean stock and a roast log with weight loss.
- Orders filled from the oldest fresh roast; a roast plan for what is short.
- Repeat deliveries the drinker can skip, pause or stop.
- Fresh, resting and last-bag states on the shop page.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Card payments, courier labels, roaster machine links. Put it behind HTTPS before using it on the internet.
