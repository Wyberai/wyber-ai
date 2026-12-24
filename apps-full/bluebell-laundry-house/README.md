# Bluebell Laundry House

Linen back folded like new: a laundry website with collection rounds, counts and invoices. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3372 and create the owner account. The website is at `/`; the laundry signs in at `/?admin`. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Van rounds with limited stops.
- Pieces counted in and back.
- Weekly repeats and missed calls.
- Invoices from delivered work.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Route mapping or card payments. Put it behind HTTPS before using it on the internet.
