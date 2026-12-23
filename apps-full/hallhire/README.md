# Hallhire

Community rooms by the hour. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3156 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Pencilled holds that lapse if unconfirmed.
- Weekly series booked all or nothing.
- Member discount and capacity limits.
- Deposit returned or kept with a reason.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Card payments, door locks, licences for alcohol or music. Put it behind HTTPS before using it on the internet.
