# Chartline

Appointments and patient flow for a clinic's day. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Open http://localhost:3027 and create the owner account. Keep the `_kit` folder beside this one.
Set `SAMPLE=off` before the first run to start empty. Data is in `data/app.db`.

## What it does
- Appointment types of different lengths with no double-booking.
- Arrived, waiting, in room and done, with live waiting times.
- A waiting-room screen that shows codes and rooms, never names.
- No-show rate and average wait.
- Owner and staff accounts, API keys, signed webhooks, MCP at `/mcp`.

## Not included
Clinical records, prescriptions, insurance claims, certification for any health regulation. Put it behind HTTPS before using it on the internet.
