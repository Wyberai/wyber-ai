# Gigpay

What you earned per shift. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3214 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Installs to a phone home screen; screens work offline.
- Shifts from worked to invoiced to paid; late ones flagged.
- Real hourly rate after costs.
- Tax set-aside guide and spreadsheet export.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Sending invoices, bank feeds, tax advice, app store packages. Put it behind HTTPS before using it on the internet.
