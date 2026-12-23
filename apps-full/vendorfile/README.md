# Vendorfile

Supplier records, offer comparison and contract dates. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3018 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Suppliers upload their own certificates; expired ones block approval.
- Offers scored with weights fixed up front; choosing against the score needs a reason.
- Contracts with the date notice must be given by, including self-renewals.
- Full activity trail.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
File uploads (a reference or link is stored), purchase orders, payments, reminder emails. Put it behind HTTPS before using it on the internet.
