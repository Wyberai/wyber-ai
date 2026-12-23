# Fuelbook

What the car really costs. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3262 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Installs to a phone home screen; screens work offline.
- True economy between full tanks.
- All costs, per kilometre.
- Renewal reminders; driver fills checked.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Pump receipts scanning or car telematics; no app store packages. Put it behind HTTPS before using it on the internet.
