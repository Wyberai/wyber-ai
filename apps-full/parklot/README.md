# Parklot

Numbered bays with a live map and a gate desk. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3111 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Drivers hold a bay; holds lapse if they do not arrive.
- Gate in and out by number plate, walk-ins included.
- Tariff with free minutes, hourly rate and daily cap; monthly passes.
- Takings by day and what is still owed.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Barrier or camera control, card payments. Put it behind HTTPS before using it on the internet.
