# Kestrel Physio

Back to the things you stopped doing: a physiotherapy website with bookings and home exercise plans. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3311 and create the owner account. The website is at `/`; the clinic signs in at `/?admin`. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Book with one of two physios.
- A plan of three exercises at most.
- Daily ticks and pain score from home.
- Clinical notes kept from the patient page.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
A certified medical record system; check health data duties before real use. Put it behind HTTPS before using it on the internet.
