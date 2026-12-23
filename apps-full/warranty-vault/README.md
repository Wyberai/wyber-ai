# Warranty Vault

Warranties, expiry warnings and claims. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3058 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Cover end dates worked out, with a warning sent once before they end.
- One open claim per item, with a history and value recovered.
- Customers can register purchases and claim from a private page.
- Search and CSV export.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Receipt file storage (links only), vendor integrations, sending email. Put it behind HTTPS before using it on the internet.
