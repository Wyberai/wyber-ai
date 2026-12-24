# Glasshouse Garden Cafe

Lunch among the tomato vines: a garden cafe website with sittings, tables and allergy notes. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3390 and create the owner account. The website is at `/`; staff sign in at `/?admin`. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Smallest table that fits.
- Private glasshouse for groups.
- Allergies on the floor list.
- This morning's picking.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Card deposits or a till. Put it behind HTTPS before using it on the internet.
