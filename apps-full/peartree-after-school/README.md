# Peartree After School

Snack, homework, then mud: an after school club website with places, a signed register and fees. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3392 and create the owner account. The website is at `/`; staff sign in at `/?admin`. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Places per weekday.
- Family form and collection password.
- Sign in and out register.
- Monthly fees.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Safeguarding records, a regulator's approval or card payments. Children's data needs proper data protection care before real use. Put it behind HTTPS before using it on the internet.
