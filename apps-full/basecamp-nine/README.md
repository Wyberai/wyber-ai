# Basecamp Nine

Bookings, permits and kit for expedition trips. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3064 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Trips with places, a minimum to run, deposits and automatic guarantee.
- Each client's waiver, emergency contact, balance and permit dates checked.
- Kit issued and returned; a trip cannot close with kit out.
- Public trip page and a private page for every client.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Taking payments, issuing permits, legal waiver wording, safety or weather advice. Put it behind HTTPS before using it on the internet.
