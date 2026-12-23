# Nightshift Handover

What the next shift must know, signed for. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3097 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Notes by area and priority with personal acknowledgement.
- Actions claimed, commented and closed with an outcome.
- A handover the next person can only accept after reading what matters.
- Searchable history.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
A regulated clinical or safety-critical handover system, paging or alarms. Put it behind HTTPS before using it on the internet.
