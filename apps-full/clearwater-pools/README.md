# Clearwater Pools

Blue water, no guesswork: a pool care website with a round, written water readings and reports. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3345 and create the owner account. The website is at `/`; the team signs in at `/?admin`. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Round by weekday and frequency.
- Water reading on every visit.
- A dose must be written when a reading is out.
- Owner's report page and money owed.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Card payments or route mapping. Put it behind HTTPS before using it on the internet.
