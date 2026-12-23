# Willowmere Spa

Two hours with nothing to answer: a day spa website with live times, vouchers and a diary. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3325 and create the owner account. The website is at `/`; the team signs in at `/?admin`. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Times only when therapist and room are free.
- Pregnancy limits what can be booked.
- Gift vouchers with a balance.
- 48 hour cancellation.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Card payments or a full medical consultation record. Put it behind HTTPS before using it on the internet.
