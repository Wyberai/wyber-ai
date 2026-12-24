# Snoutbox

A monthly box of treats and toys for pets. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3115 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Plans with limited places; each pet's size and allergies.
- A monthly run that picks safe items and avoids repeats.
- Packing labels; sent only once paid and complete.
- Owners pause, end, update and pick a favourite.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Card payments or recurring billing, courier labels. Put it behind HTTPS before using it on the internet.
