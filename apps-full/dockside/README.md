# Dockside

Berths, stays and harbour bills for a marina. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3062 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Map of pontoons showing empty, reserved, moored and due out.
- Reservations that fit the boat and never overlap; visitors book online.
- Bill by nights and length, extras, payments and overstays.
- Move or extend a stay without clashing.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Taking payments, tide or weather data, VHF or gate systems, sending email. Put it behind HTTPS before using it on the internet.
