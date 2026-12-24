# Pinwheel Party Entertainers

Forty children, one calm adult in charge: a party entertainer website with age-fit acts and checked staff. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3397 and create the owner account. The website is at `/`; the team signs in at `/?admin`. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Acts matched to age.
- Only staff with checks in date.
- Travel time between parties.
- Run sheet and arrival time.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Verifying background checks with any authority, or card payments. Put it behind HTTPS before using it on the internet.
