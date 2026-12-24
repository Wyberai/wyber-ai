# Lensloan

Glass for the job. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3161 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Serial-numbered copies with a week rate.
- Deposit or insurance, ID before handover.
- Condition out and back; late and damage fees.
- Service bench and moving bookings to another copy.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Card payments or deposit holds, identity verification services. Put it behind HTTPS before using it on the internet.
