# Northlight Photography

Pictures where nobody is saying cheese: a photographer's website with bookings and private galleries. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3314 and create the owner account. The website is at `/`; the studio signs in at `/?admin`. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Half days that cannot be sold twice.
- Written quote accepted online.
- Private gallery with a pick limit.
- Proofs shrunk in the browser.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Card payments or full-size file delivery. Put it behind HTTPS before using it on the internet.
