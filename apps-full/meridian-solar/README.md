# Meridian Solar

Know what your roof can really do: a solar installer's website with an honest estimate. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3323 and create the owner account. The website is at `/`; the team signs in at `/?admin`. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Estimate with its assumptions shown.
- Survey, proposal or a plain no.
- Installation milestones.
- Monthly output against the promise.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
An engineering design or a financial guarantee. Put it behind HTTPS before using it on the internet.
