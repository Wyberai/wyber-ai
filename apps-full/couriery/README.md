# Couriery

Book, dispatch and track courier runs. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3068 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Priced online booking and a board with one lane per rider.
- Vehicle capacity enforced; late and urgent runs stand out.
- A phone page for each rider with proof of delivery and failed attempts.
- Tracking page for the sender.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Live GPS, route planning, card payments, sending email or text. Put it behind HTTPS before using it on the internet.
