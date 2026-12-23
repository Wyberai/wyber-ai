# Kettlewell Teas

Leaf tea with tasting notes. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3185 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Stock by weight and lot, oldest first.
- Pouch sizes, basket and free postage.
- Subscriptions that renew themselves.
- Tasting notes, brew timer and ratings.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Card payments, courier labels, food labelling rules. Put it behind HTTPS before using it on the internet.
