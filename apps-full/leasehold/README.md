# Leasehold

Property management for a landlord or small letting agency. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3009 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Units by building, with vacant, let and ending-soon at a glance.
- Leases that cannot overlap; monthly rent raised once; payments cover the oldest debt first.
- Arrears list and reminders, repairs with contractor and cost.
- A private tenant page with their statement and repair requests.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Taking card payments, bank feeds, sending email, deposit scheme registration. Put it behind HTTPS before using it on the internet.
