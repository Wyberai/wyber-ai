# Ember Oven Company

Wood fired ovens built to stay: an oven builder's website with a size planner and build stages. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3373 and create the owner account. The website is at `/`; the yard signs in at `/?admin`. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Planner offers only ovens that fit.
- Site advice and price.
- Thirty percent orders it.
- Seven curing fires then a lesson.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
A building regulations or fire safety assessment, or card payments. Put it behind HTTPS before using it on the internet.
