# Freightline

Loads, carriers and proof of delivery. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3098 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Sell and buy rate on every load, margin by lane.
- Carriers cannot be booked past their insurance date.
- A driver link to collect, update and record who signed.
- Customer tracking that hides carrier and rates; invoice only after delivery.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Telematics or GPS, freight marketplace links, signature or photo capture, accounting. Put it behind HTTPS before using it on the internet.
