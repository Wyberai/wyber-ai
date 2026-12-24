# Volunteerly

Volunteer rotas, sign-ups and hours. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3050 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Shifts that repeat weekly, with numbers needed and required skills.
- Each volunteer has a private page to book and cancel.
- No double-booking or overfilling; reminders sent once.
- Attendance and hours given per person.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Sending email or texts, background checks, payments. Put it behind HTTPS before using it on the internet.
