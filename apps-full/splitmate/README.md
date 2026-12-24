# Splitmate

Who owes who on the trip. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3220 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Installs to a phone home screen; screens work offline.
- Friends join by private link, no account.
- Even or weighted shares; agree or question.
- Fewest payments to settle up.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Sending money, currency conversion, app store packages. Put it behind HTTPS before using it on the internet.
