# Tankwatch

Water testing for pools, ponds and aquariums. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3039 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Safe ranges for pool, freshwater and marine water.
- Says what to add and how much for the volume of water.
- Closes the pool or tank on a dangerous reading until a clean test.
- Trends, an exportable log and a public board for the poolside.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Sensor or probe connections, text alerts, legal compliance advice. Dose amounts are a guide only. Put it behind HTTPS before using it on the internet.
