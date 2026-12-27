# NDR Rescue architecture

## Data flow

```mermaid
flowchart LR
  T[Sandbox TMS] -->|Open NDR pages or AWB| I[Ingestion]
  I --> S[Encrypted tenant snapshot]
  S <-->|Revision check| A[Conversation service]
  C[Customer link / eval hook] <-->|Messages| A
  O[Ops inbox] <-->|Signed session| A
  A -->|Validate pincode| T
  A -->|Persist intent| S
  A -->|Same key on every attempt| T
  A -->|Filtered vocabulary only| L[Groq strict intent classification]
  L -->|Draft suggestions| A
  T -->|Acknowledgement| A
  G[GitHub Actions] -->|Authenticated tick| A
```

The browser serves an operator inbox and a separate customer chat. The public simulation runs the same conversation logic with fictional data, a local transport adapter and browser storage. Real sandbox requests go to the Node function in Mumbai. A developer can run the same HTTP handler locally.

## Boundaries and state

| Code | Responsibility |
| --- | --- |
| `lib/groq.mjs` and `public/core/cues.mjs` | Server-only credentials, strict classification, delivery vocabulary filtering, shared request budget and safe fallback. |
| `api/index.js` | Validates JSON, dispatches the two eval hooks, issues a signed desk session and private customer links, protects maintenance. |
| `lib/service.mjs` | Maps tenant, AWB and NDR to one conversation. Polls pages, coordinates takeover, suppresses contacts and drains due work. |
| `public/core/intent.mjs` | Character trigram similarity over authored examples, explicit language patterns, address extraction and IST date rules. |
| `public/core/agent.mjs` | State transitions, reviewed brand settings, confirmation and pending writes. |
| `public/core/words.mjs` | Reviewed responses in four language variants. Text generation does not require an external language model. |
| `lib/tms.mjs` | Single fixed TMS host, bearer auth, pagination, rolling rate budget, backoff and write payloads. |
| `lib/store.mjs` | AES-256-GCM encrypted, compressed records. Redis in deployment, atomic file replacement in a single local process. |
| `public/app.js` and `public/chat.js` | Live operator console and customer-only view. |

### Ingestion

Connecting a sandbox key fetches the first 50 open NDRs and starts a polling session. Manual sync reads the next page. Scheduled maintenance fetches up to five pages and four due carrier checks per active tenant per tick. A null cursor restarts the sweep. Overlapping pages are safe because the ID is derived from the tenant, AWB and NDR. A changing upstream list can skip rows until a later pass. Opening an AWB directly fetches it immediately if a conversation is not already active. Eval-only tenants do not import unrelated shipments.

### Conversation policy

1. Select the opening by failure reason and saved language. Fall back to English. A reply can change the language. Check STOP before takeover or closure.
2. Hand off on a staff request, unsupported brand action or repeated ambiguity. Close abuse politely, redirect unrelated questions and decline concessions. An operator can take over and reply. Resuming clears any old proposal because takeover invalidates the previous confirmation.
3. Extract a draft. Resolve relative dates in IST and reject Sundays or dates outside today through day three. Collect line, landmark and pin. Check the TMS pincode endpoint before proposing an address. For COD, request a link only after customer approval.
4. Display the proposal. A correction revises it. Only a separate affirmative reply authorizes the write. Validate dates again on confirmation. STOP needs no confirmation and sends no acknowledgement to the customer.
5. No response after 30 minutes creates one reminder. Silence for another hour transfers the case to the desk. The scheduler runs on a best-effort basis. Inbox and customer reads also check due work.

### Failure semantics

The service serializes turns for a case within an instance. Redis uses an atomic revision comparison and updates the sorted set of due tenants with the encrypted snapshot. A changed case revision rejects stale work. A change to a different case can be merged on the next attempt. Local storage is single-process only.

Before a write, persist the approved fields, action, due time and idempotency key. The TMS receives `ndr-{conversation_id}-{action}` on every attempt. An upstream commit followed by a broken response is retried with the same bytes and key. A restart between sending and recording success leaves the intent available for replay. Correctness relies on the TMS honouring that header. The app cannot guarantee exactly-once dispatch across independent systems.

Every call, including a retry, reserves one of 30 slots in a rolling 60.5-second budget per key. Network failures, 408, 429 and 5xx get up to five total tries with exponential backoff, jitter and Retry-After. Terminal validation errors require desk review. Transient failures leave a pending action with a delayed retry. Acknowledged slots, address updates and link sends count as rescue actions. Only an explicit return becomes a confirmed RTO. Final delivery and successful payment require downstream evidence.

### Trust and limits

- Redis holds encrypted tenant credentials, contact digests, transcripts, drafts, timeline events and pending intents. Separate HMAC-derived keys isolate snapshots. Keep `RESCUE_SECRET` stable. Losing it makes existing records unreadable.
- The application never passes stored customer fields or transcripts to a model or prints transcripts, request bodies, tokens or upstream response details. Groq receives only allowlisted delivery words and an enumerated question type for ambiguous requests. Unknown words are redacted. Numeric, link and address cues bypass the model. A lossy filter can miss meaning, so every proposed action still needs a separate locally recognized confirmation. Authenticated operators can see customer text to resolve the case.
- Desk credentials are scoped to a tenant and expire after eight hours. Disconnect pauses polling. A customer link is a 24-hour bearer capability kept in the URL fragment. It exposes that chat, brand and the last four AWB characters. Keep it private. The eval ID is also a capability. Disable the eval flag outside evaluation.
- This is a sandbox pilot. A production deployment should replace the shared-key desk login with per-operator SSO and audit identities, rate-limit inbound traffic at the edge, enforce retention and deletion, and split the per-tenant snapshot into per-case rows with an indexed outbox. One compressed snapshot is convenient at pilot scale but grows with history and increases contention. The single-process demo uses local storage and must only receive fictional data.
- GitHub Actions invokes `/api/tick` every five minutes when scheduled runs are available. Scheduling delays, provider outages and usage limits can delay reminders. The web channel displays outbound messages in the chat. The optional voice adapter targets a single consenting test recipient and is off by default.

## Operations and reconciliation

Each tenant has an encrypted policy map and a renewable work schedule. A worker reserves a three-minute lease before processing due tasks. A crash leaves a bounded delay. Manual and scheduled retries claim the case revision before calling the TMS, reuse the pending operation key and block expired dates. Disconnect stops feed imports, automatic carrier checks and voice dispatch. Acknowledged actions are tracked separately from subsequent carrier evidence.

The optional Twilio adapter reserves one call per eligible test NDR, verifies signed form posts and checks the call ID, expected step and timeout. A voice reply enters the same state machine as chat. A human takeover or chat reply ends voice processing. See the [operator guide](docs/operations.md) for consent and pricing boundaries, failure handling and measurement assumptions.