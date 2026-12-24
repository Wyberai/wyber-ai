# Pedal Courier Shop

Send across town by bike. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3186 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Zone, weight and speed pricing with surge.
- Dispatch with cargo bike rules.
- Rider page: pick up, signed delivery.
- Public tracking and late warnings.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Live GPS, maps, card payments. Put it behind HTTPS before using it on the internet.
