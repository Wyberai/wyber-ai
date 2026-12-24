# Sorrel Lane Nutrition

Food advice that fits your week: a nutritionist's website with a food diary, two-change plans and check ins. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3396 and create the owner account. The website is at `/`; the practice signs in at `/?admin`. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Food diary from a private link.
- Two changes at a time.
- Daily ticks.
- Check in after two weeks.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
A certified clinical record system, a nutrient database or card payments. Health data needs proper data protection care before real use. Put it behind HTTPS before using it on the internet.
