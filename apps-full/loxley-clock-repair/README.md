# Loxley Clock Repair

Ticking again, and keeping time: a clock repairer's website with estimates and a fortnight's timekeeping test. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3398 and create the owner account. The website is at `/`; the workshop signs in at `/?admin`. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Booked in with condition notes.
- Estimate answered online.
- Two week test with readings.
- Guarantee from collection.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Parts ordering, courier booking or card payments. Put it behind HTTPS before using it on the internet.
