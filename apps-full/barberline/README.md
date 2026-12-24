# Barberline

Choose your chair and time. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3108 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Free times from each barber's hours and the length of the service.
- Customers move or cancel their own visit; a waitlist hears about openings.
- A chair-by-chair day view with no-show history.
- Takings and no-shows per barber.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Card payments or deposits, text messages. Put it behind HTTPS before using it on the internet.
