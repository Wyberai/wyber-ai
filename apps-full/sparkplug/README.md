# Sparkplug

Bays, job cards and estimates for a repair shop. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3072 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Day view of bays that cannot be double booked; online booking.
- Estimate lines the customer approves or declines from their link.
- Not marked ready until approved work is done; keys only once paid.
- History by registration.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Parts ordering, vehicle data lookup, card payments, sending email or text. Put it behind HTTPS before using it on the internet.
