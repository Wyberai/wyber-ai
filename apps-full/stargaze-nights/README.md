# Stargaze Nights

Telescopes and a dark field. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3193 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Places and loan telescopes per night.
- Clear, cloud or off: everyone is told.
- Moon phase for every date.
- Arrivals and a sighting log.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Card payments, weather forecasts. Put it behind HTTPS before using it on the internet.
