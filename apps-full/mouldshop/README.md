# Mouldshop

Injection tooling tracked shot by shot. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3095 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Presses and tools: only a free press big enough.
- Shots and scrap per run; service due by shot count blocks mounting.
- Full history of mounting, faults and toolroom work.
- Life used and scrap rate per tool.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Reading counters from machines, job scheduling, quality certification. Put it behind HTTPS before using it on the internet.
