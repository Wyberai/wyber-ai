# Gradebook Nine

Gradebook and register for teachers. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3010 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Mark sheet you type straight into, with missing and excused.
- Weighted categories and letter grades worked out for you.
- Marks stay private until you return the work; each family gets a private report page to print.
- Register with absences, classes assigned to teachers.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Timetabling, parent accounts, sending email, school system imports. Put it behind HTTPS before using it on the internet.
