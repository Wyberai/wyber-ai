# Venuescout

Find the room for the night. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3177 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Search by numbers, access, budget and night.
- One hold per night that lapses if unanswered.
- Hosts accept or decline and block nights.
- Deposits confirm; balances tracked.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Card payments, licensing checks, contracts. Put it behind HTTPS before using it on the internet.
