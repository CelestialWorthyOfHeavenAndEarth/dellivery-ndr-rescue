# Dellivery NDR Rescue

[Open the live app](https://dellivery-ndr-rescue-snowy-three.vercel.app) · [Discovery](docs/discovery.md) · [Architecture](ARCHITECTURE.md) · [Walkthrough](docs/walkthrough.md)

Recover a failed delivery in English, Hindi, Hinglish or Tamil. Customers can correct an address, choose a slot, switch to a payment link or confirm a return. Operators can see the timeline, take over the chat and resume automation. Every TMS write uses a stable idempotency key.

## Try it in two minutes

1. Open **Customer chat** on the first demo conversation. Confirm the address or send a correction. Check the outcome and timeline.
2. Choose **New conversation**, pick *Unreachable* and type `कल शाम`. Confirm only if the proposed date is correct. Sundays and dates beyond the three-day window are unavailable.
3. Choose **Take over** on an active case, send an operator reply, then switch back with **Resume AI**. Try `STOP` on a separate conversation.
4. Open **Performance** to inspect the rescue denominator and modelled cost.

The demo uses 32 fictional conversations in browser storage. It simulates serviceability and writes. Do not enter personal data. **Demo data → Connect sandbox** switches to the hosted [Dellivery test API](https://d2fx6o52qv8n2b.cloudfront.net/). It accepts a sandbox key, imports the first page and starts polling until you disconnect. The desk login expires after eight hours. Use **Open AWB** to load a specific shipment. The link icon beside **Customer chat** copies a private 24-hour chat URL for a second device. Anyone holding that link can act as the customer. No SMS or WhatsApp notifications are sent.

## Operations and voice

Open **Operations** to edit brand settings, simulate a failed write and retry it, or try a browser voice call. The optional Twilio adapter is disabled by default and limited to a configured test shipment and consenting phone. **Performance → Simulate carrier updates** shows how final delivery, RTO, payment and re-attempt metrics change with later evidence. See the [operator guide](docs/operations.md) for setup, limits and recovery procedures.

The automated suite includes 42 new synthetic multilingual cases outside the pilot pack. The initial run passed 32 of 42. All 42 passed after fixing ambiguous alternatives, negated requests and opt-outs. These are regression examples after tuning. They cannot establish hidden-test accuracy.

## Groq interpretation

Set `GROQ_API_KEY` in `.env.local` or as a Sensitive Production variable in Vercel, then redeploy. The server uses `openai/gpt-oss-20b` with [strict structured output](https://console.groq.com/docs/structured-outputs). Try a new unreachable conversation with `Could the driver swing by the following day after lunch?` or `Could I settle the bill electronically instead?`. The timeline records a Groq suggestion when the model contributes. The first message creates a proposal. Confirm separately to authorize the TMS write.

Groq receives only recognized delivery words and an enumerated question type. Unknown words become redaction markers. Messages containing numbers, links or address cues skip the model. No transcript, name, AWB, credential, address or landmark field is included. This intentionally lossy filter can increase clarification or handoffs. Replies use reviewed English, Hindi, Hinglish and Tamil templates. STOP, takeover, concessions, addresses, explicit slots and confirmation run locally.

The shared allowance is 6 requests per rolling minute and 80 per rolling day. The anonymous demo is further limited to 2 per minute and 12 per day. These are application limits selected below the documented [Groq free-plan limits](https://console.groq.com/docs/rate-limits), which may change. Provider errors, quota exhaustion and a five-second timeout fall back to local rules. The optional telephone adapter is separate and disabled by default. The free plan is appropriate for a pilot, with capacity dependent on the Groq account. The 300-example replay runs locally without spending this quota.

## Local setup

Use Node 24. The runtime uses built-in modules. Development dependencies reproduce the bundled font and icons with `node scripts/assets.mjs`.

```sh
npm ci
npm test
npm start
```

Visit [localhost on port 3080](http://127.0.0.1:3080). Copy `.env.example` to `.env.local` for sandbox testing. Set `ENABLE_EVAL=true` to enable the hooks. A sandbox key is needed only for the live feed and integration tests. Local encrypted state is stored under `work/state`. Never commit it, the dataset or any environment files with secrets.

## Automated evaluation

Both hooks are enabled on the live URL. Use the sandbox's `POST /v1/sandbox/tenants` with a JSON name to obtain a disposable key. Send JSON to the paths below. Replace the placeholders with values from **that tenant**, since sample AWBs are not shared between tenants.

```http
POST /api/eval/conversations
Content-Type: application/json

{"awb":"<sandbox-awb>","tms_api_key":"<sandbox-key>"}
```

```json
{"conversation_id":"<opaque-id>","messages":[{"text":"..."}]}
```

```http
POST /api/eval/conversations/<opaque-id>/messages
Content-Type: application/json

{"text":"Tomorrow evening please"}
```

The second hook returns `{"messages":[{"text":"..."}]}` after processing. Send the confirmation separately. Silent opt-out, takeover and duplicate confirmations can return an empty array. Read the shipment timeline in the TMS to verify the result. Treat the conversation ID as private.

| Check | How to run |
| --- | --- |
| Branches, dates, consent, retries, HTTP and isolation | `npm test` |
| Replay the pilot pack | Extract `sample_conversations.jsonl` locally and run `node scripts/eval.mjs path/to/sample_conversations.jsonl` |
| Five real TMS outcomes | Start the local server, then run `npm run smoke -- --fresh` |
| Pagination, private chat and takeover | `node scripts/desk-smoke.mjs --fresh` |
| Groq paraphrase, confirmation and TMS read-back | `node scripts/groq-smoke.mjs --fresh` with a configured server key |
| Test a deployment | Pass its base URL as the first argument after either smoke script's filename. Use only your own trusted deployment. |

Live checks create **new shipments and change their sandbox records**. Use a disposable tenant. The `--fresh` option provisions an isolated test tenant without printing or saving its key. Omit it to supply your own disposable `TMS_API_KEY`. The sandbox may reuse the same phone across different newly generated AWBs, so a prior STOP can legitimately suppress the next opening. The suite runs opt-out last and checks that a later shipment for the same contact stays silent.

The 30 requests/minute limit includes external QA reads and may delay checks. The lost-response regression injects a committed write followed by a dropped response and asserts one stored booking after retry and recovery.

## Replay results

The 300 supplied examples passed locally, including 97 re-attempts, 55 address corrections, 31 prepaid requests, 26 returns, 21 silent customers, 20 polite closures, 18 redirects, 17 prohibited-promise requests and 15 opt-outs. This is an in-sample regression result. It does not estimate accuracy on unseen traffic.

The harness fixes the clock to Monday 21 December 2026 and mocks the TMS. It compares the action, action count, expected address or slot fields and malformed-pin rejection, plus silence and opt-out behaviour. It assumes serviceability for well-formed pins. Separate tests cover unserved pins and Sunday dates. The deployed service checks serviceability with the real sandbox.

At an **assumed ₹0.50 per outbound message**, 805 sends divided across 183 positive actions cost **₹2.20 per recovery**. Change `RUPEES_PER_MESSAGE` for a different scenario. This excludes hosting, staff and carrier charges. A recovery here is an acknowledged operational change. A payment link can remain unpaid and a re-attempt can still fail.

## Deployment

Vercel serves `public/` and rewrites API paths to `api/index.js`. Production uses the Vercel Marketplace Upstash Redis REST connection. Configure `KV_REST_API_URL`, `KV_REST_API_TOKEN`, a stable random `RESCUE_SECRET`, `ENABLE_EVAL=true` and a separate random `CRON_SECRET`. Set the same cron secret in GitHub Actions. For another deployment, update the repository guard and URL in `.github/workflows/maintenance.yml`. Deploy with `vercel deploy --prod`. Confirm `/api/health` and run the smoke checks.

The local server runs maintenance every minute. The hosted scheduler requests a sweep every five minutes, subject to GitHub Actions delays. The desk refreshes every 15 seconds while visible. Production readiness gaps and the incident playbook are covered in [Architecture](ARCHITECTURE.md) and [Walkthrough](docs/walkthrough.md).

## Attribution

The pilot brief and sandbox come from India AI Open. Pilot files are excluded from this repository. [Inter](public/inter-license.txt) and [Lucide](public/lucide-license.txt) are distributed under their respective licenses.
