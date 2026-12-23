# Raceday

Enter the run, get your number. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3133 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Early and late prices, age limits, numbers on entry.
- Waiting list that moves up on withdrawal.
- Check-in once paid; emergency contacts at the desk.
- Finish times with overall and category places.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Card payments, chip timing. Put it behind HTTPS before using it on the internet.
