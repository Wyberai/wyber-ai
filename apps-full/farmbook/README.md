# Farmbook

Field, crop and spray records for a farm. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3031 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Each field's crop and rotation, warning before the same family returns too soon.
- Spray records with wind limit and waiting periods that block early harvest.
- Field jobs, including ones that need dry ground.
- Yield per hectare and margin by crop; spray record export.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Satellite maps, weather feeds, machinery links, approval for any certification scheme. Put it behind HTTPS before using it on the internet.
