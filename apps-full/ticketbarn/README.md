# Ticketbarn

Local gig tickets without the fees shock. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3125 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- All-in price shown; capacity never oversold.
- A code per ticket, admitted once at the door.
- Refunds go back on sale; cancelling refunds everyone.
- Settlement between the act and the venue.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Card payments, printed or QR tickets, payouts. Put it behind HTTPS before using it on the internet.
