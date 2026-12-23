# Pagecount

Finish the books you start. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3204 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Installs to a phone home screen; screens work offline.
- Page tracking, offline updates sent later.
- Pages a day to finish by your date; streak.
- Yearly target, ratings and kept quotes.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Book database or barcode lookup, app store packages. Put it behind HTTPS before using it on the internet.
