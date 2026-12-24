# Stillwater Acupuncture

Unhurried treatment, clear expectations: an acupuncture clinic website with health checks and review points. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3394 and create the owner account. The website is at `/`; the clinic signs in at `/?admin`. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Health flags checked first.
- Score before each session.
- Review point stops a course.
- Session and payment record.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
A certified clinical record system or card payments. Health data needs proper data protection care before real use. Put it behind HTTPS before using it on the internet.
