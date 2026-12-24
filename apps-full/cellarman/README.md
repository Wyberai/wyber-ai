# Cellarman

Stock counts and reordering for a bar. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3077 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Stock on hand with part bottles, par levels and value.
- Counts compared with till sales to show what is missing.
- One-press orders by supplier in whole packs, never doubled.
- Deliveries booked in, short ones flagged.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Till integration (sales are typed in), sending orders to suppliers, accounting. Put it behind HTTPS before using it on the internet.
