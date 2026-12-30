# Sales desk: what is missing, and the order to build it

Written 30 Dec 2026. Provider and legal points come from web search results, mostly vendor blogs. Confirm them with the provider or a lawyer before paying or sending at volume.

## What exists (built, not live, never run against a real service)

Lead upload and research, pipeline, tasks, manager reports, email plays for every stage and call outcome (sent through Continuum), reply and opt-out sync, one-lead-at-a-time dialer using the SDR's own phone.

## What modern tools do

| Kind | Examples | What they are known for |
|---|---|---|
| AI outbound SDR | 11x, Artisan, AiSDR | Find, write and send with little human input, often with an approval mode |
| AI inbound SDR | Qualified (Piper) | Answers website visitors, qualifies, books the meeting |
| Sequencing | Apollo, Outreach, Salesloft, Lemlist, Instantly | Email, calls and tasks in one cadence; WhatsApp is rarely built in |
| Data and signals | Clay | Enrichment and triggers |

## The gaps

### A. Interest to reply in minutes (biggest gap)
- Cal.com bookings go to a separate consultations table. They reach the desk only on the daily 03:00 UTC job or a manual sync.
- Expo form leads reach the CRM at once, but nobody is assigned or alerted.
- No alert to an SDR, no automatic assignment, no response-time clock.
- No "wants more info" action that sends the information straight away.
- No information pack to send: what we build, past work, price ranges, booking link.

### B. Channels
- WhatsApp: none for sales. The repo's WhatsApp client is for the app-building bot, sends plain text only, and its webhook treats any incoming message as a builder user. Sales needs its own number and webhook.
- SMS: none.
- LinkedIn: no manual task steps.
- No single thread per lead showing email, WhatsApp, SMS and calls together.

### C. Follow-up by agents
- Nothing reads a reply and works out what the person wants.
- Nothing drafts or sends an answer, nudges a silent lead, offers times or confirms a meeting.
- No meeting reminders or no-show follow-up.

### D. Calling
- No provider connected: no click to call in the browser, no automatic logging, recording, transcript or call summary.
- No connect-only-on-pickup dialing.

### E. Team
- No SDR training: scripts, objections, practice calls, scorecards.
- No targets or leaderboard. No handoff from the desk to a quote (quotes exist in admin).

### F. Guard rails
- One do-not-contact tag today. Messaging needs consent recorded per channel, with when and how, and a stop on one channel honoured on all.

## Three countries: no one provider covers them properly

| | Calls | WhatsApp | SMS |
|---|---|---|---|
| US | Twilio, Telnyx or Plivo | Sources conflict on whether marketing templates are delivered to US numbers. Replies to people who message us are fine. Business-started WhatsApp calls are not available | 10DLC registration; marketing texts need written consent |
| India | Twilio calls India only from non-Indian numbers. For local numbers: Exotel, Ozonetel or similar, with telemarketer registration | Works with opt-in and approved templates; calling API available | DLT registration of company, sender name and templates |
| UAE | Twilio bars outbound calls from its UAE numbers. Needs a UAE trade licence and a local provider | Messages work with opt-in and approved templates; calling position unclear | Registered sender ID with AD- prefix, consent, daytime hours only |

So the desk should have one calling screen and one messaging layer, with the provider chosen per country.

An AI voice must not cold call in the US: it counts as an artificial voice under the TCPA and needs prior consent. Use voice AI for people who asked to be called.

## How instant follow-up should work

1. Trigger: website form, booking, inbound reply or message, or the SDR tapping "Interested" or "Send info".
2. Within a minute: assign an owner, alert them, send the information email.
3. WhatsApp: until an API number is approved, one button opens WhatsApp on the SDR's phone with the message filled in. With the API: an approved template first, free text for 24 hours after they reply.
4. SMS: only in countries where registration is done and consent is recorded.
5. Agent: reads each reply, sorts it (wants info, price, meeting, later, stop), drafts the answer. SDR approves. Stop requests and information-pack sends can run on their own.
6. No answer: follow-ups on day 1, 3 and 7, then nurture.

## Build order

| Step | What | Needs from the founder |
|---|---|---|
| 0 | Put the built desk live and test with our own addresses | SQL, keys, sending mailbox |
| 1 | Speed to lead: instant capture, assignment, alert, info email, WhatsApp button, timer | Information pack content |
| 2 | Follow-up agent, one thread per lead, booking and reminders | Approve what may send by itself |
| 3 | WhatsApp API number, then SMS | Business verification and registrations |
| 4 | Calling provider, US first; recording and call summaries | Provider account and number |
| 5 | SDR training and scorecards | Pitch and price ranges |

Start registrations early, as they take days to weeks: Meta business verification, US 10DLC, India DLT, UAE sender ID. India and UAE each depend on having a registered company there.

## Sources

- https://helix.ml/growth/best-ai-sdr
- https://www.amplemarket.com/blog/best-multichannel-sales-outreach-tools-in-2026
- https://www.revenuehero.io/blog/what-is-speed-to-lead-in-2026-benchmarks-data-and-real-expectations
- https://voltade.com/blog/whatsapp-business-calling-api
- https://dictode.com/guides/whatsapp-marketing-rules-pricing-gcc-india
- https://www.telerivet.com/blog/uae-sms-compliance-tdra-ad-prefix
- https://www.infobip.com/docs/essentials/asia-registration/dlt-registration
- https://help.twilio.com/articles/4408675845019-SMS-Compliance-and-A2P-10DLC-in-the-US
- https://www.twilio.com/en-us/guidelines/in/voice
- https://www.twilio.com/en-us/guidelines/ae/voice
