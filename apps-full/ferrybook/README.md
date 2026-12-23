# Ferrybook

Sailings, bookings and manifests for a small ferry. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3092 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Passenger and vehicle limits with no overselling.
- Online booking with named passengers; check in by reference.
- A printable manifest and no-shows recorded on departure.
- Cancel a sailing and every passenger is queued a message.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Maritime safety or regulatory compliance, card payments, sending email. Put it behind HTTPS before using it on the internet.
