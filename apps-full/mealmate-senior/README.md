# Mealmate

Warm lunches brought round. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3139 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Diet and allergies matched to each day's dish.
- Round in stop order with door notes and kitchen counts.
- No answer alerts the contact and stays open until followed up.
- Family page to skip days; monthly statement.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Card payments, route mapping, emergency services. A missed door still needs a person to act. Put it behind HTTPS before using it on the internet.
