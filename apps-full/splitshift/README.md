# Splitshift

Share tips fairly and get everyone to agree. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3060 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Cash and card split by hours and role points, exact to the cent.
- Each person sees how their share was worked out and agrees or queries it.
- Any change clears agreement; paid pools lock.
- Monthly totals with CSV export.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Payroll, tax, moving money, legal advice on tip rules. Put it behind HTTPS before using it on the internet.
