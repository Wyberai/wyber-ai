# Ramp Ready

Defects, parts and release for line maintenance. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3055 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Go or no-go per aircraft from open defects and deferral limits.
- Parts requested, fitted with serial numbers, and low stock flagged.
- Independent certification: the mechanic cannot release their own work.
- A permanent record on every work order.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
An approved or certified maintenance system: a record-keeping aid only. No manuals, approvals or electronic signatures. Put it behind HTTPS before using it on the internet.
