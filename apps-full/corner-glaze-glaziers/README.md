# Corner Glaze Glaziers

Boarded today, glazed this week: a glazier's website with urgent call outs, up front prices and glass orders. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3395 and create the owner account. The website is at `/`; glaziers sign in at `/?admin`. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Open windows go first.
- Price from the measured size.
- Safety glass where needed.
- Glass order list.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Building regulations certification, supplier ordering or card payments. Check the safety glass rules that apply to you. Put it behind HTTPS before using it on the internet.
