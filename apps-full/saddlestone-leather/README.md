# Saddlestone Leather

Bags that improve with scuffs: a leather maker's website with a queue, hide stock and lifetime repairs. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3368 and create the owner account. The website is at `/`; the workshop signs in at `/?admin`. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Leather only promised once.
- Queue with expected dates.
- Stamped number on each piece.
- Restitching claims by number.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Card payments or postage labels. Put it behind HTTPS before using it on the internet.
