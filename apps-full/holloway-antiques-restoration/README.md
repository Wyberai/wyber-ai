# Holloway Antiques Restoration

The chair your grandmother sat in: a restorer's website with photo estimates and a bench queue. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3346 and create the owner account. The website is at `/`; the workshop signs in at `/?admin`. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Photos sent from a phone.
- Estimate range, or advice to leave it.
- Never over the estimate without agreement.
- Workshop photos on the owner's page.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Card payments or valuations. Put it behind HTTPS before using it on the internet.
