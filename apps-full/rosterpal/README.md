# Rosterpal

Your shifts and swaps. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3233 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Installs to a phone home screen; screens work offline.
- Offer, confirm and repeat weekly shifts.
- Swaps with a taker and the manager's approval.
- Clashes refused, overnight included; weekly hours.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Payroll, clocking in, app store packages. Put it behind HTTPS before using it on the internet.
