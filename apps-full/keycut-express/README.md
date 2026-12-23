# Keycut Express

Copies posted tomorrow. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3166 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Key codes checked per blank; stock counted.
- Honest dispatch day from bench limit and cut-off.
- Restricted keys verified before cutting.
- Codes masked once posted.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Card payments, courier booking, locksmith licensing checks. Put it behind HTTPS before using it on the internet.
