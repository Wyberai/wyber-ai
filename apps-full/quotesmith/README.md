# Quotesmith

Quoting for trades and small services. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3014 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Price book, optional extras, tax, deposit and your margin.
- A link where the customer picks extras and accepts by typing their name.
- Versions: changing a sent quote keeps what they saw before.
- Expiry, chase list, win rate and reasons for losing.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Taking the deposit, legally certified signatures, sending email. Put it behind HTTPS before using it on the internet.
