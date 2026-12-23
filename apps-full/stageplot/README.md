# Stageplot

Running a live show: cue sheet, stage plot and crew calls. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3022 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Cue sheet with planned times, and a GO button the whole crew follows.
- Shows how late you are running and warns about curfew.
- Drag-and-drop stage plot, crew call list with arrivals.
- A read-only backstage board anyone can open.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Triggering lights or sound equipment, ticketing, contracts. Put it behind HTTPS before using it on the internet.
