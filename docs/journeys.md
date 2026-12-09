# The four journeys

Before any release is called ready, these four must finish for a customer, in a real browser, on the live site.
`node scripts/journeys.mjs` runs them and says PASS, FAIL or SKIP for each. A SKIP is never a pass.

| # | Journey | Runs on its own after each release | Needs from the owner for the full run |
|---|---------|------------------------------------|---------------------------------------|
| 1 | Build: a built project opens, preview draws | No | `JOURNEY_COOKIE`, `JOURNEY_PROJECT_ID` (a test account and one built project). The AI build itself: `npx vitest run src/lib/release-check` |
| 2 | Publish: app draws in its sealed frame, browser lock works, form sends and tells the visitor | Yes (without sending a form) | `JOURNEY_SUBMIT_FORM=1` to send one real test enquiry |
| 3 | Sign-in and saved data: sign-in shows, signs in on laptop and phone, a saved record is on both | Only that the sign-in form shows | `JOURNEY_EMAIL`, `JOURNEY_PASSWORD`, `JOURNEY_DATA_TEXT` |
| 4 | Payment: pressing Pay opens a real checkout in test mode | No | `JOURNEY_PAY_URL`, `JOURNEY_PAY_BUTTON`, with TEST keys connected |

Set the owner's values in your own PowerShell window, never in chat:

```powershell
$env:JOURNEY_EMAIL = "test-account@example.com"
$env:JOURNEY_PASSWORD = "..."
$env:JOURNEY_DATA_TEXT = "text of a record you saved once"
node scripts/journeys.mjs
```

Every release: run it, and do not promote while any line says FAIL. Say publicly only what has passed.
Add a new journey here whenever a customer finds a break the four did not catch.

## Payments without anyone's keys
A fake Stripe and a fake Razorpay run the real gateway and the real app-side `buy()` in a real browser, in the sealed frame, with a switch for each way things go wrong: provider down, garbage answer, timeout, key refused, window closed, receipt tampered, wrong amount, repeated or unsigned messages, browser lost before confirming. Run it with:

```powershell
$env:LOCAL_CHROME_PATH = "C:/Program Files/Google/Chrome/Application/chrome.exe"; npx vitest run src/lib/app-functions/payment-scenarios.live.test.ts
```

It proves how the platform behaves. It does not prove that the real Stripe or Razorpay accept our requests: that is journey 4, with your own test keys.
