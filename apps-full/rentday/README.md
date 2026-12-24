# Rentday

Tenant's rent and repairs. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3290 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Installs to a phone home screen; screens work offline.
- Rent raised monthly; arrears worked out.
- Tenant records payments; you confirm.
- Repairs with photos and a timeline.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Collecting money, deposits or tenancy law advice; no app store packages. Put it behind HTTPS before using it on the internet.
