# Glucose Notes

Readings your nurse can follow. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3248 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Installs to a phone home screen; screens work offline.
- Target ranges by time of day.
- Time in range and a two-week chart.
- Timed read-only link for the clinic.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
A medical device, meter pairing or dosing advice; no app store packages. Put it behind HTTPS before using it on the internet.
