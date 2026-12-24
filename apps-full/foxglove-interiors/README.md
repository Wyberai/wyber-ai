# Foxglove Interiors

Rooms that look like you live there: an interior designer's website with line by line budgets. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3337 and create the owner account. The website is at `/`; the studio signs in at `/?admin`. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Consultation booking.
- Mood board with colours.
- Client approves each line.
- Order and arrival tracking.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Card payments or supplier ordering. Put it behind HTTPS before using it on the internet.
