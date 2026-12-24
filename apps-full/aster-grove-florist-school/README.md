# Aster Grove Florist School

Learn to make it stand up: a florist school website with class places, waiting lists and certificates. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3387 and create the owner account. The website is at `/`; the studio signs in at `/?admin`. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Eight places a class.
- Waiting list moves up.
- Flower order from bookings.
- Printable course certificate.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Card payments or an accredited qualification. Put it behind HTTPS before using it on the internet.
