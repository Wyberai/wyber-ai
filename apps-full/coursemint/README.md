# Coursemint

Enrolments for short classes and workshops. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3029 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Public timetable where people take a place or join the waiting list.
- A freed place is offered in order and held for a few days.
- Register, fees, part payments and refunds.
- Each student has a private page for their place.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Taking card payments, sending email, lesson content. Put it behind HTTPS before using it on the internet.
