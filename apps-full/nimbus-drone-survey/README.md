# Nimbus Drone Survey

Roof views without scaffolding: a drone survey website with airspace checks, flight log and labelled images. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3383 and create the owner account. The website is at `/`; pilots sign in at `/?admin`. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Airspace check before any date.
- Wind limit and flight log.
- Labelled pictures with marks.
- Images on the client's page.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
A live airspace chart, aviation authority approval or card payments. Put it behind HTTPS before using it on the internet.
