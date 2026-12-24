# Rosterly

Shift rota for a shop, restaurant or clinic. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3008 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Week planner with drafts, publishing and copy-last-week.
- No double booking, minimum rest, weekly hour limits and approved leave.
- Open shifts and swaps that wait for the manager, clock in and out.
- Wage cost and hours for each week.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Payroll, geofenced clocking, sending the rota by email or text. Put it behind HTTPS before using it on the internet.
