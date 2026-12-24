# Guardpost

Guard patrols, incidents and client reports. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3049 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Checkpoint codes per site; guards check in from a phone.
- Missed and overdue rounds flagged.
- Incidents with severity that only move forward, closed by a supervisor.
- Daily report, and a private page for each client without guard names.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
NFC or GPS hardware, live alarms or phone calls, sending email, payroll. Put it behind HTTPS before using it on the internet.
