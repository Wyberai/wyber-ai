# Tutorloop

Lessons, notes and money for private tutors. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3042 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Weekly bookings that cannot clash, for one tutor or several.
- Lesson notes and homework on a private family page.
- Late cancellations and no-shows charged by your notice period.
- Balances and statements by student.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Taking card payments, video calls, calendar sync, sending email. Put it behind HTTPS before using it on the internet.
