# Chairside Lab

Dental lab cases from prescription to dispatch. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3084 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Practices send prescriptions from their own link with patient references only.
- A bench board by stage against each fit date.
- Questions to the practice hold the case until answered.
- Remake and on time rates, and a monthly billing list.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Scan or design file handling, medical device documentation, invoicing or payments. Put it behind HTTPS before using it on the internet.
