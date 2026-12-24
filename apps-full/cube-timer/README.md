# Cube Timer

Scramble, solve, shave a second. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3278 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Installs to a phone home screen; screens work offline.
- Fresh scrambles; hold-and-release timer.
- Ao5 and Ao12, +2 and DNF.
- Club table and export.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Competition-certified scrambles or timing hardware; no app store packages. Put it behind HTTPS before using it on the internet.
