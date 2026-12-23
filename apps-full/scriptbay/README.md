# Scriptbay

A video channel's pipeline from idea to results. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3051 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Ideas ranked by interest against effort.
- Scripts with running time and a built-in teleprompter.
- Shot lists and a publish checklist that gate each stage.
- A six-week schedule showing gaps, and views and earnings per video.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Video editing or uploading, pulling statistics from video platforms. Put it behind HTTPS before using it on the internet.
