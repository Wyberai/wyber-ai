# Fieldstone Masonry

Walls that look like they were always there: a stonemason's website with sample panels and stage payments. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3391 and create the owner account. The website is at `/`; masons sign in at `/?admin`. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Stone and lime estimate.
- Sample panel approval.
- Stage payments.
- No lime below 5°.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Listed building consent or card payments. Treat the material figures as a starting point. Put it behind HTTPS before using it on the internet.
