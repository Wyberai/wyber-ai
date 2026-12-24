# Cairn Outdoor Guides

The mountain, with someone who knows it: a guiding website with group limits, kit lists and weather calls. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3388 and create the owner account. The website is at `/`; leaders sign in at `/?admin`. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Leader to client limits.
- Kit list to tick.
- Forecast and go call.
- Day log with turn-backs.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
A live weather feed, a leader qualification check or card payments. Medical notes need proper data protection care before real use. Put it behind HTTPS before using it on the internet.
