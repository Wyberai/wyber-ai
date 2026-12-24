# Morrow Architects

Extensions that bring the light in: an architecture studio website with options, fees and planning dates. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3335 and create the owner account. The website is at `/`; the studio signs in at `/?admin`. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Site chat booking.
- Three costed options the client picks from.
- Fee stages billed as they finish.
- Eight week planning decision clock.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Drawing software or submission to a council. Put it behind HTTPS before using it on the internet.
