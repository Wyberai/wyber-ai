# Hivekeeper

Hive inspections, treatments and honey records. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3067 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Comb view of every hive, coloured by what the last inspection found.
- Next check date, sooner for hives in trouble.
- Honey cannot be recorded while a treatment withholding period runs.
- Treatment and harvest records with lot numbers, as CSV.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Veterinary advice, official registration returns, weight sensors. Set withholding days from the product label. Put it behind HTTPS before using it on the internet.
