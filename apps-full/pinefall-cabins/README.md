# Pinefall Cabins

A week where the phone gives up: a cabin site with real availability. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3303 and create the owner account. The website is at `/`; keepers sign in at `/?admin`. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Public site with live nightly availability.
- Priced by night, weekend, season and dog.
- Holds that lapse; no double booking.
- Changeover rounds and key codes.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Taking payments or syncing other booking sites. Put it behind HTTPS before using it on the internet.
