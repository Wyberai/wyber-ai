# Recallist

Bring people back when they are due. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3063 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Recall dates from each service's interval.
- A daily call list with attempts, a gap between tries and lapsing.
- Self-booking link, and the next recall set when they attend.
- Contact consent respected; what is booked and what lapsed.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
A patient record: no clinical notes. No sending of texts or email, no diary sync. Put it behind HTTPS before using it on the internet.
