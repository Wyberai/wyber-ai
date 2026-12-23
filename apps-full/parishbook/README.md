# Parishbook

Services, hall hire and a public calendar for a parish or community centre. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3059 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Repeating services that hold their rooms.
- Online hire requests checked for clashes, with set-up time between.
- Approval, fee and deposit, and the deposit returned afterwards.
- A public what's-on page that never shows who hired.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Taking payments, giving or donations, membership records, sending email. Put it behind HTTPS before using it on the internet.
