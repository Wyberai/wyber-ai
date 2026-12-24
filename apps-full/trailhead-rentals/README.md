# Trailhead Rentals

Outdoor gear hired by the day. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3106 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Numbered units, availability by date with drying time.
- Online reservation with deposit; the seventh day free.
- Check out, check in, late fees and damage from the deposit.
- Damaged units held for repair.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Card payments or deposit holds, signed waivers. Put it behind HTTPS before using it on the internet.
