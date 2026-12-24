# Meadowsweet Midwives

Care that remembers your name: a midwifery website with named midwives, visits and birth wishes. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3369 and create the owner account. The website is at `/`; midwives sign in at `/?admin`. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- One named midwife, small caseload.
- Visits with private notes.
- Urgent signs say ring 999.
- Birth wishes in your own words.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
A maternity record system or an emergency line. Messages are queued for email, so check clinical and data protection duties before use. Put it behind HTTPS before using it on the internet.
