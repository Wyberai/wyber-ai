# Dealtide

Sales pipeline (CRM) for a small team. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3001 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Drag deals between stages; won and lost with reasons; value, close date and owner.
- Calls, meetings, notes and follow-up tasks on each deal; overdue list.
- Contacts and companies, CSV import and export.
- Forecast: weighted pipeline, win rate, days to win, lost reasons, sources.
- Owner and rep accounts. Reps change their own and unassigned deals.
- Enquiry form at `/?enquire` that creates a lead with a follow-up.
- API keys, signed webhooks, MCP at `/mcp`.

## Not included
Sending or syncing email, calendar sync, password reset by email, several pipelines.
Put it behind HTTPS before using it on the internet.
