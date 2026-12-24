# Scorepad League

Fixtures, results and tables for a local league. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3071 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Round robin fixtures drawn for any number of teams.
- Captains report a score and the other side confirms or disputes it.
- Table with goal difference tie breaks, cards and discipline points.
- Semi-finals and a final, and a public page.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Referee scheduling, pitch booking, player registration or payments. Put it behind HTTPS before using it on the internet.
