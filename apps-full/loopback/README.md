# Loopback

Feedback, voting and a roadmap for your product. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3048 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Public board where people suggest and vote; you choose what shows.
- Demand weighted by what customers pay, against effort.
- Merge duplicates without losing or doubling votes.
- Everyone who asked is told when it is planned, shipped or declined.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
In-app widget, email sending, integrations with issue trackers or billing. Put it behind HTTPS before using it on the internet.
