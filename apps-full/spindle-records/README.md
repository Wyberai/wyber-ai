# Spindle Records

A second-hand record shop's racks and shop page. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3105 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Every copy listed with vinyl and sleeve grades.
- Buy-ins with what you paid; margin and money tied up.
- Holds that lapse by themselves.
- Want list told when a match arrives.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Card payments, barcode or catalogue lookups, marketplace listings. Put it behind HTTPS before using it on the internet.
