# Ironwood Flooring

Floors sanded, dust kept out: a floor sander's website with guide prices, damp checks and fixed quotes. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3381 and create the owner account. The website is at `/`; the crew signs in at `/?admin`. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Guide price from room sizes.
- No quote on a damp floor.
- Choose from samples left.
- Walk-on and furniture dates.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Card payments or supplier ordering. Put it behind HTTPS before using it on the internet.
