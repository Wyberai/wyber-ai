# Eventmill

Enquiries to run of show for an event venue. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3037 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Public enquiry page and a month calendar.
- Rooms that cannot be double-booked, with time to turn them round.
- Priced proposals the client accepts; the deposit confirms the date.
- A timed run of show to tick off on the day.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Taking card payments, sending email, legal e-signature, ticket sales. Put it behind HTTPS before using it on the internet.
