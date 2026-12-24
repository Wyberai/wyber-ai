# Tindall Roofing

Dry rooms before the next storm: a roofer's website with a quoting desk. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3301 and create the owner account. The website is at `/`; the crew signs in at `/?admin`. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Public website with services and from prices.
- Quote requests with photos; leaks jump the queue.
- Surveys, written quotes that expire, online acceptance.
- Before and after photos on the customer's page.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Payments, deposits or accounting. Put it behind HTTPS before using it on the internet.
