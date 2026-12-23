# Slicehaus

Square pies on a long ferment. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3148 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- A fixed number of pies a night, set by the dough.
- Collection times with an oven limit; limited specials.
- Dough plan: what to mix and when.
- Fire, box, collect; paid before it leaves.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Card payments or delivery. Put it behind HTTPS before using it on the internet.
