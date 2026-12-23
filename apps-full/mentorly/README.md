# Mentorly

Mentoring pairs that actually meet. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3099 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Sign-up with topics; suggested matches within each mentor's capacity.
- Either side logs meetings; notes stay private to the writer.
- Quiet pairs found and nudged.
- Pairing history without repeating past matches.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Video calls or calendar sync, safeguarding checks, sending email. Put it behind HTTPS before using it on the internet.
