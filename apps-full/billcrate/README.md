# Billcrate

Invoicing and expenses for a small business. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3002 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Draft, send, part-pay and void invoices with tax and discount; numbers never skip.
- Client view link that prints or saves as PDF.
- Repeat invoices, weekly overdue reminders, expenses, ageing report, CSV.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Card payments, sending email, several currencies at once, tax filing. Put it behind HTTPS before using it on the internet.
