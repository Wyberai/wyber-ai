# Redbrick Lofts

Attics that earn their keep: a loft conversion website with head height checks, fixed quotes and staged payments. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3359 and create the owner account. The website is at `/`; the office signs in at `/?admin`. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Honest head height check.
- Fixed price with optional extras.
- Changes approved by the customer.
- Payments follow finished stages.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Structural design, planning advice or card payments. Height figures are rules of thumb to replace with your own. Put it behind HTTPS before using it on the internet.
