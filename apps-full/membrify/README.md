# Membrify

Memberships for a club, gym or society. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3033 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Plans, free trial week, public join page and a member card.
- Renewals that never lose or give away days, with a grace period.
- Freeze that adds the days back.
- Door check-in by code, reminders, and who has stopped coming.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Collecting card payments or direct debits, door hardware, sending email. Put it behind HTTPS before using it on the internet.
