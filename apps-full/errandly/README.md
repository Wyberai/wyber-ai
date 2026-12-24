# Errandly

Small jobs, done today. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3183 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Checked runners take one job at a time.
- A four digit code proves it was done.
- Stale claims return to the board.
- Shopping money, ratings, fees and disputes.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Card payments, identity or background checks, live tracking. Put it behind HTTPS before using it on the internet.
