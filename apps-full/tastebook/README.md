# Tastebook

Meals out worth repeating. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3287 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Installs to a phone home screen; screens work offline.
- Dishes scored, with photos.
- Want-to-try list and a where-to-go pick.
- A favourites link for friends.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Maps, bookings or public reviews; no app store packages. Put it behind HTTPS before using it on the internet.
