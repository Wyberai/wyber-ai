# Jobcard

Field service: booking, site visits, sign-off and invoices. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3025 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Schedule by technician with no double-booking; a phone view of the day.
- Arrive, add parts from stock, record the work, customer signs on screen.
- Labour billed in quarter hours; numbered invoice from the card.
- Parts stock with low warnings.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Route planning, offline use, taking payment, sending the invoice by email. Put it behind HTTPS before using it on the internet.
