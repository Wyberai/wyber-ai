# Stockpilot

Inventory for a small warehouse or shop. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3005 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Stock by location from a movement history; it can never go below zero.
- Receive, issue, transfer and count; average cost.
- Suppliers, purchase orders with part delivery, automatic reorder drafts, CSV.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Barcode camera scanning, sales channel sync, accounting export. Put it behind HTTPS before using it on the internet.
