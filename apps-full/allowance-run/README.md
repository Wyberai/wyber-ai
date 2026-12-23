# Allowance Run

Jobs that pay the kids. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3267 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Installs to a phone home screen; screens work offline.
- Own link per child to claim and finish.
- Parents approve before anything is paid.
- Balances, goals and cashing out.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Holding or sending real money; no app store packages. Put it behind HTTPS before using it on the internet.
