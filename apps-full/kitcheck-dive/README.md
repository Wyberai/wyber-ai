# Kitcheck Dive

Gear checked before the water. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3279 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Installs to a phone home screen; screens work offline.
- Buddy check done by the other diver.
- Problems, low gas and overdue service block a pass.
- Kit service dates and a record.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Dive planning or clearance to dive; no app store packages. Put it behind HTTPS before using it on the internet.
