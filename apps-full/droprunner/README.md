# Droprunner

Every parcel, stop by stop. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3201 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Installs to a phone home screen; screens work offline.
- Each driver sees their own round and reorders it.
- Delivered or missed with a reason; retry next day.
- Private tracking link with stops before yours.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Maps and navigation, photo proof, app store packages. Put it behind HTTPS before using it on the internet.
