# Harbinger Pest Control

Gone, and the gap sealed: a pest control website with case reports, visits, proofing and contracts. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3386 and create the owner account. The website is at `/`; technicians sign in at `/?admin`. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Urgent cases first.
- Gentlest method before poison.
- Entry points sealed to close.
- Product log and contracts.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
A certification body, label guidance for products or card payments. Put it behind HTTPS before using it on the internet.
