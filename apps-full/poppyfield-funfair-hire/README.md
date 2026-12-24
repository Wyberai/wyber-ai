# Poppyfield Funfair Hire

The fete sorted in one call: a funfair hire website with date checks, pitch needs and bookings. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3382 and create the owner account. The website is at `/`; the yard signs in at `/?admin`. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Stock and crew checked by date.
- Pitch size and power listed.
- Deposit confirms the date.
- Weather call to the organiser.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Ride inspection certificates or card payments. Put your real insurer details in Admin before use. Put it behind HTTPS before using it on the internet.
