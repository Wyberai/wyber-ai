# Buildsheet

Bills of materials that do not drift. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3086 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Parts proposed and approved by a second person.
- Nested assemblies with rolled-up quantities and cost.
- Numbered releases that never change, with what has drifted since.
- Purchasing CSV of bought parts.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
CAD integration, stock control, supplier ordering. Put it behind HTTPS before using it on the internet.
