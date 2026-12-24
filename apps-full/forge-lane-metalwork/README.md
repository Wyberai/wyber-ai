# Forge Lane Metalwork

Gates that close properly for decades: a blacksmith's website with site visits, drawings and approvals. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3366 and create the owner account. The website is at `/`; the forge signs in at `/?admin`. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Site visit then drawing revisions.
- Bar gaps kept under 100 mm.
- Half paid before iron is bought.
- Galvanising and hanging dates.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
CAD drawing, structural calculations or card payments. Put it behind HTTPS before using it on the internet.
