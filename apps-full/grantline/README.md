# Grantline

Grant applications and awards for charities. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3020 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Deadlines at a glance, with how much of each application is ready.
- Draft the funder's questions with word limits and reusable answers; no silent overwrites.
- Budget lines that cannot be overspent once awarded.
- Funder reports scheduled automatically.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Funder search, submitting to funder portals, accounting export, reminder emails. Put it behind HTTPS before using it on the internet.
