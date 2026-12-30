# Sales desk dialer: providers and calling rules (29 Dec 2026)

## What is built
`/desk/dialer`: one lead at a time per SDR, inside that lead's calling hours, at most twice a day, people who did not
pick up come back the next day (up to 6 tries). The SDR's own phone or softphone places the call (a `tel:` link).
No calling provider is connected.

Because there is one call per SDR, nobody is rung with no one to speak to them. It also means "connect the rep only
when someone picks up" is not done: that needs a provider, and ringing several people per rep drops calls.

## Volume
1,000 calls per SDR per day is one every 29 seconds over 8 hours. One line at a time gives roughly 100 to 200 dials a
day (our estimate: ring time, talk time and notes).

## Rules (check with a lawyer before relying on any of this)
| Market | What we found | Hours the dialer uses |
|---|---|---|
| UAE | Cabinet Resolutions 56 and 57 of 2024: prior approval, company-registered numbers, 9am to 6pm, Do Not Call Register, fines reported from AED 10,000 to 150,000. | Mon to Fri 9 to 18, Dubai |
| India | TRAI: promotional calls from 140-series numbers, telemarketer (DLT) registration, Do Not Disturb scrubbing. | Mon to Sat 10 to 19, India (our own narrow window) |
| US | Easiest to get numbers. Auto-dialled calls to mobiles need prior consent (TCPA). | Mon to Fri 11 to 20, Eastern (8am to 5pm Pacific; does not cover Alaska or Hawaii) |

## Providers
| | Good for | Cost seen (third-party, unverified) | Catch |
|---|---|---|---|
| Twilio | US now; browser and phone bridging by API | US $0.014 a minute; UAE $0.13 to $0.36 (sources disagree) | No UAE local or India 140 numbers for this use |
| Telnyx | US, cheapest | US about $0.007 a minute | Same |
| Plivo | US, India minutes | US $0.0115 a minute | Same |
| Exotel, Ozonetel, MyOperator | India | Per seat from about Rs 700 to $25 a month, plus minutes; no official API price list found | Need the Indian company and registration |
| du / e& business lines | UAE | Ask them | Need the UAE trade licence; dial from those phones with this screen |

## Recommendation
1. Now: SDRs use this dialer with phones in your company's name.
2. US first for a provider: connect Twilio (rep's phone rings, then the lead) under the existing US company, if it
   qualifies for numbers.
3. UAE and India: register, then take numbers from a local provider.

Sources: [UAE Ministry of Economy](https://www.moet.gov.ae/en/-/ministry-of-economy-and-telecommunications-and-digital-government-regulatory-authority-review-regulatory-legislations-in-organizing-operational-mechanisms-for-telemarketing-companies-in-the-uae-and-enhancing-consumer-protection-in-line-with-best-practices),
[Clyde & Co on the UAE rules](https://www.clydeco.com/en/insights/2024/07/uae-tightens-telemarketing-regulations-what-you-ne),
[MediaNama on TRAI number series](https://www.medianama.com/2026/07/223-trai-releases-clarification-designated-promotional-transactional-number-series/),
[voice API price comparison](https://www.open.cx/blog/programmable-voice-api-pricing),
[Exotel pricing guide](https://www.cloudtalk.io/blog/exotel-pricing/).
