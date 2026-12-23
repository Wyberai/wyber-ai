# Stallfinder Eats

Food trucks, where they are today. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3167 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- One truck per pitch, booked ahead.
- Trucks check in, post delays and mark sold out.
- Live list and map; follower emails with stop link.
- Pitch fees for days attended.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Card payments, real maps or GPS, licence verification. Put it behind HTTPS before using it on the internet.
