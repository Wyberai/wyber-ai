# Larkspur Dental

Calm care for nervous teeth: a practice website with real booking. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3300 and create the owner account. The website is at `/`; the practice signs in at `/?admin`. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Public website with treatments and prices.
- Real free times across two chairs, emergency time held.
- Patients say what worries them; staff see it.
- Confirm, attend, recalls and messages.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Clinical records, payments or a medical-device system; check data protection duties before real patient use. Put it behind HTTPS before using it on the internet.
