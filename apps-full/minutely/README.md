# Minutely

Meetings that end in owned, dated actions. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3076 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Agenda, decisions, notes and actions, then closed and sent.
- One owner and a date for every action; moved dates are counted.
- Open actions carry into the next meeting of the series.
- A page for each owner, and follow-through per person.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Audio recording or transcription, calendar sync, sending email. Put it behind HTTPS before using it on the internet.
