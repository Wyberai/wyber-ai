# Stonebridge Tutoring

Confidence first, marks follow: a tutoring website with assessments, matching and monthly notes. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3326 and create the owner account. The website is at `/`; teachers sign in at `/?admin`. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Assessment booking.
- Teacher matched by subject, stage and time.
- Session log with confidence.
- Monthly note the parent sees when sent.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Card payments, safeguarding records or background checks. Put it behind HTTPS before using it on the internet.
