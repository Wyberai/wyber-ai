# Fleetnote

Keeps a small fleet roadworthy. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3012 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Service due by date or distance, insurance and inspection warnings.
- Bookings that cannot overlap; keys out and back with odometer readings.
- Drivers report faults; an unsafe one takes the vehicle off the road.
- Costs by vehicle and type, fuel use per 100 km.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
GPS tracking, fuel card imports, tolls, reminders by email or text. Put it behind HTTPS before using it on the internet.
