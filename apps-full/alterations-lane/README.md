# Alterations Lane

Hems, zips and fit fixes. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3163 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Garments tagged and priced from a list.
- Ready dates worked out from the bench load.
- Extra work waits for the customer's yes.
- Deposits on big jobs; paid before collection.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Card payments, label printing. Put it behind HTTPS before using it on the internet.
