# Ravenscroft Surveyors

Know the house before you buy it: a surveyors' website with fees, inspections and rated reports. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3371 and create the owner account. The website is at `/`; surveyors sign in at `/?admin`. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Fee from level, price and age.
- Inspection diary.
- Rated findings with repair costs.
- Phone headlines before release.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
A professional body's report format or card payments. Put it behind HTTPS before using it on the internet.
