# Sales desk: end-to-end review, 30 December 2026

Found by reading the code of the desk and of Continuum's reply reader. Nothing was run against a real database or mailbox, and no product code was changed.

## Status, 30 December

Gaps 1 to 19 are fixed, uncommitted and not deployed. The desk is on `feat/sdr-crm-core`; the Continuum changes (1, 2, 14) are in `projects/continuum-reply-fix` on `fix/reply-reading`. 20 and 21 are settings to check; 22 (commit) is still open. Gap 8 was solved by warning the SDR on the draft. To test safely set `DESK_TEST_ONLY=true` and `DESK_TEST_EMAILS`.

## Stop: these would hurt a real person or lead on day one

| # | Gap | What happens | Where |
|---|-----|--------------|-------|
| 1 | A friendly reply can be read as "unsubscribe" | The reply text includes the quoted email, which ends with our "Unsubscribe:" line. "Yes, call me at 3" marks them do-not-contact and suppresses them. The rule was tested on a sample quoted reply. | `outbound.ts` syncReplies; Continuum `imapWorker.ts` keeps the first 500 characters |
| 2 | One reply is counted again and again | Continuum reads unread mail every 15 minutes, leaves it unread, searches by date (not time) and saves a new record each time. Each looks new to the desk: new alert, new draft, old draft dismissed. | Continuum `imapWorker.ts` |
| 3 | Out-of-office counts as a reply | Their emails stop, the stage moves to Replied and the SDR is told to answer now. | Continuum `/inbox` returns them; the desk does not filter |
| 4 | Booking a call does not stop the emails | Someone in the four-email sequence who books still gets "Should I close your file?". Same for an enquiry when the information email is not sent. | `meetingChanged`, `flagEnquiry` |
| 5 | A removed SDR still gets lead details | Their leads stay theirs, and new enquiries and meeting alerts go to their address with name, phone and email. | `flagEnquiry`, `draftDue`, team route |
| 6 | UAE numbers do not match | `+971 50 123 4567` and `050 123 4567` are treated as two people; `501234567` is treated as no number, so an uploaded row with no email is dropped. | `crm/contact.ts` normalizePhone |

## Gaps in how the work flows

7. An uploaded or researched list cannot be emailed in bulk. Each email sequence is started lead by lead.
8. A reply asking for details gets the automatic email and also an SDR draft.
9. An enquiry nobody answers is alerted once. No escalation or reassignment.
10. Assignment ignores working hours and leave.
11. No handover: the team lead is not told when a meeting is booked.
12. A meeting booked online is not counted for any SDR in Reports.
13. Meeting times in emails and alerts are in UTC, not the person's time.
14. Replies are picked up by Continuum only every 15 minutes, so a reply can wait about 20 minutes.
15. A reply from a different address (a colleague, a second inbox) is ignored without a trace.
16. A lead marked Lost or Won who enquires again keeps that stage.
17. The older admin agents draft messages for the same contacts and ignore who owns them.
18. Changing a stage in the admin CRM, or accepting a quote, does not stop desk emails.

## Cannot be tested or launched yet

19. The desk refuses to email our own addresses, so there is no safe end-to-end test.
20. Reply checking needs `IMAP_POLL_ENABLED` on Continuum; not verified.
21. The booking webhook needs `CAL_WEBHOOK_SECRET` and may need a paid Cal.com plan; not verified.
22. Everything since pull request 92 is uncommitted, and the full test suite has not run since the dialer.

## Not built

WhatsApp and SMS sending, a calling provider with recordings, a callback number, SDR training and targets, a consent record.

## Not reviewed

Screen-by-screen usability, the lead finder sources against real accounts, database performance at volume, and whether signing in as an SDR triggers customer welcome emails.

## Suggested order

1–6 first, then 19 so it can be tested, then commit, then 7–13.
