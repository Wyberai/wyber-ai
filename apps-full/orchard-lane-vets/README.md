# Orchard Lane Vets

Gentle medicine for nervous pets: a vet practice website with bookings and pet records. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3313 and create the owner account. The website is at `/`; the practice signs in at `/?admin`. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Separate lists for dogs, cats and small pets.
- Estimates approved before treatment.
- Vaccination reminders.
- A page per family with all their pets.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
A dispensing or controlled drugs record. Put it behind HTTPS before using it on the internet.
