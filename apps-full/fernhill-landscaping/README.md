# Fernhill Landscaping

Gardens that survive a real week: a landscaping website with visits, designs and planting care. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3319 and create the owner account. The website is at `/`; the team signs in at `/?admin`. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Visit booking and site survey.
- Plants checked against soil and shade.
- Versioned designs the client accepts.
- Stage payments and monthly care list.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Card payments or horticultural advice beyond the built-in plant list. Put it behind HTTPS before using it on the internet.
