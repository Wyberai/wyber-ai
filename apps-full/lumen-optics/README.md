# Lumen Optics

Frames you forget you are wearing: an optician's website with test booking, prescriptions and recalls. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3330 and create the owner account. The website is at `/`; the practice signs in at `/?admin`. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Forty minute appointments.
- Prescription written up on a private page.
- Glasses tracked from lab to fitting.
- Recalls when the next test is due.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
A clinical record system or card payments. Put it behind HTTPS before using it on the internet.
