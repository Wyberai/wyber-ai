# Sable Tailoring

Made to your shoulders, not a chart: a tailor's website with fittings, measurements and order stages. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3353 and create the owner account. The website is at `/`; the workroom signs in at `/?admin`. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Fitting times booked online.
- Measurements kept per client.
- Half paid before cloth is cut.
- The basted fitting cannot be skipped.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Card payments or pattern drafting. Put it behind HTTPS before using it on the internet.
