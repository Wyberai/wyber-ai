# Pawsheet

Patient records and diary for a small vet clinic. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3026 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Owners, pets, warnings, visit history and a weight chart.
- Treatments draw down stock, set the next due date and respect dose limits.
- A 20-minute diary, recall list and reminders.
- Owners get a page with what is due, without clinical notes.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Lab or imaging links, controlled-drug registers, taking card payments, sending email. Put it behind HTTPS before using it on the internet.
