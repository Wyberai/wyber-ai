# Surfcheck

Swell, tide and the morning call. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3276 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Installs to a phone home screen; screens work offline.
- Ratings against what each spot likes.
- Crew call and who is going.
- Session log per person.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Live forecast or tide data; no app store packages. Put it behind HTTPS before using it on the internet.
