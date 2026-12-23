# Stitchbay Workshop

Sewing machines by the session. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3184 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Three sessions a day, no double booking.
- Passes, credits and a notice period.
- Induction needed for heavier machines.
- Faults refund bookings; service reminders.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Card payments, door access. Put it behind HTTPS before using it on the internet.
