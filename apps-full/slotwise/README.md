# Slotwise

Appointment booking for a salon or studio. Needs Node 22.13 or newer. Nothing to install.

    node app.mjs

Booking page: http://localhost:3000. Staff desk: http://localhost:3000/?desk (the first visit creates the owner account).
Keep the `_kit` folder beside this one. Set `SAMPLE=off` before the first run to start without the sample salon.
Data is in `data/app.db`; back up that folder.

## What it does
- Online booking: service, person, day, free time. A private link lets the client move or cancel.
- No double booking. Working hours, tidy-up time and time off are respected.
- Day diary with drag to move, visit status, clients and notes, services, team, staff sign-ins.
- Reports: earnings, no-shows, service totals, how full each diary is.
- API with keys, signed webhooks, and an MCP endpoint at `/mcp`.

## Not included
- Sending email or text messages: they are recorded on the Messages screen only.
- Card payments, password reset by email, more than one location.
- Times are the server's local time, so run it in the business's time zone.

## Hosting
Put it behind HTTPS (any reverse proxy) and set `HOST=0.0.0.0` if the proxy is on another machine.
