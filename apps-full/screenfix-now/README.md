# Screenfix Now

Phone repairs with a clear price. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3175 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Price per model and fault; parts counted.
- Condition and IMEI noted at drop-off.
- No fix, no fee; parts returned to stock.
- Warranty returns booked free.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Card payments, data backup, supplier ordering. Put it behind HTTPS before using it on the internet.
