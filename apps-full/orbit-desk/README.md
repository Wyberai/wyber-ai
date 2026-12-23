# Orbit Desk

Software seats and equipment under control. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3093 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Licences with hard seat limits, yearly cost and unused seats.
- A warning from the notice date before each renewal.
- Staff request software from their own link.
- Leavers free every seat, and their equipment is chased.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Discovering installed software, provisioning accounts with vendors. Put it behind HTTPS before using it on the internet.
