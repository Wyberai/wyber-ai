# Handover Van

Vehicle walkaround before driving. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3292 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Installs to a phone home screen; screens work offline.
- Walkaround with defects and photos.
- Serious defects hold the van.
- Defect record and export.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Telematics or a legal compliance guarantee; no app store packages. Put it behind HTTPS before using it on the internet.
