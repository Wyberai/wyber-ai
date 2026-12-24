# Motorloan

Borrow a car by the hour. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3130 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Drivers approved against their licence.
- Bookings that cannot overlap; readings at both ends.
- Time, mileage, late and refuel charges with a receipt.
- Damage log; off-road cars cancel their bookings.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Card payments, keyless unlocking, a licence authority check. Put it behind HTTPS before using it on the internet.
