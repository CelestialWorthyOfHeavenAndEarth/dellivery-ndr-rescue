# Discovery note · Dellivery NDR pilot

## What breaks today

A courier records a failed attempt in the transport management system (TMS). Roughly 18% of cash-on-delivery orders fail on the first attempt. A 40-person Gurugram desk works a spreadsheet and calls customers. They reach about 35%, sometimes after a return has already started. Each return costs the brand ₹150–₹200 in freight. A stale address or a duplicate booking also costs the courier time and can trigger a penalty.

The customer needs a clear choice in their own language. The desk needs a queue, the conversation and a safe way to intervene. Couriers need one confirmed instruction in the TMS. Brand and operations leads need evidence of avoided returns, reliable delivery and cost per recovery.

## Five-day pilot

| Decision | Operating rule |
| --- | --- |
| Start | Poll the paginated open feed, deduplicate by tenant and NDR, and open the reason-specific chat. Target first message within 30 minutes of a new failed attempt. Track the historical backlog separately. |
| Recover | Offer a delivery day from today through day three in IST, skipping Sundays, with morning, afternoon or evening. For an address, collect house and street, landmark and a six-digit serviceable pincode. For COD, offer a TMS payment link. |
| Confirm | Read back the change in English, Hindi, Hinglish or Tamil. A separate affirmative reply authorizes one write. Ask once before returning an unwanted order. A customer can correct a draft. |
| Protect | STOP suppresses all chats for that contact in the tenant immediately and queues opt-out. No discounts, refunds or free shipping. Close abuse politely. Offer staff help for uncertain requests. |
| Escalate | One reminder after 30 silent minutes. Queue for the desk after 60 more minutes of silence. These timings are pilot assumptions. An operator can take over, reply and resume automation. |

The channel is a WhatsApp-style web chat. The pilot excludes real WhatsApp template approval, collecting money, production-wide phone outreach, courier dispatch changes beyond documented endpoints, commercial concessions and identity adjudication. The sandbox cannot prove that a payment cleared or a parcel arrived. A production rollout needs an approved outbound channel, operator SSO and retention policy.

## Four-week scorecard

Use unique mature shipments and compare pilot brands against matched holdouts by reason, geography, attempt number and COD value. Agree on a maturity window with ops before reporting. Report the denominator and unresolved cases alongside every rate.

| Metric | Definition and target |
| --- | --- |
| RTO rate | Final RTOs divided by eligible pilot shipments. Reconcile the reported 31% baseline cohort with ops, then target below 24%. The 18% first-attempt failure figure has a different event definition. |
| Re-attempt success | Delivered on the next run divided by completed re-attempts. Target above 70%. Join final courier scans. |
| Resolution | Median from first chat message to acknowledged TMS outcome, under two hours. Also track p90, unresolved age and failure-to-contact delay. |
| Reach and cost | Track any customer reply separately from outbound contact. Compare with 35% manual reach. Investigate costs above ₹10 per confirmed recovery. Include staff minutes, messaging and hosting in the real calculation. |

## First week and escalation

Start with a small brand cohort and shadow dispatch. Daily, sample confirmations in each language, inspect handoffs and compare the courier manifest with the audit trail. Break down invalid pincodes, link-to-payment conversion, retries, opt-outs and response latency. The desk's rescue rate counts positive TMS actions per contact. Measure avoided RTO only after joining carrier scans to the holdout.

Pause the affected action on a duplicate booking, an incorrect confirmed slot, an opt-out violation or exposed customer data. Preserve the timeline, assign a desk owner, reconcile with the courier, and verify the fix against a regression case before ramping up. Never silently schedule an alternative date.
