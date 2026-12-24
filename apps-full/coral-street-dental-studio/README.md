# Coral Street Dental Studio

Straight answers about straighter teeth: a cosmetic dental studio website with written plans and stages. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3354 and create the owner account. The website is at `/`; the studio signs in at `/?admin`. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Scan and chat booking.
- Every price written before agreeing.
- Optional extras the patient ticks.
- Stages and interest free instalments.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
A clinical record system, card payments or consumer credit compliance. Put it behind HTTPS before using it on the internet.
