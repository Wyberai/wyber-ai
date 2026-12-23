# Dogwalk Circle

Walkers your dog already likes. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3151 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Meet-and-greet and vaccinations before any walk.
- Walk limits; dogs that clash are never paired.
- Care sheet, lead rule and vet on the round.
- Out and home with a note sent to the owner.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Card payments, GPS tracking, insurance or licence checks. Put it behind HTTPS before using it on the internet.
