# Operator guide

## Voice and nonresponse

With **Demo data** active, go to **Operations → Try voice demo**. Select a language, answer the simulated call and say or type a delivery choice. Review your transcript before sending. Confirm separately, then inspect the shipment timeline. The example advances the clock through an unanswered reminder. Speech playback and recognition depend on the browser, installed voices and microphone access. A browser may process audio remotely. Use fictional information. No phone provider is required for the browser demo.

The optional Twilio adapter is disabled on the public deployment. Tests simulate a provider exchange and check the signed callbacks, speech turns, duplicate callbacks and keypad opt-out. A real telephone session has not been verified.

For a controlled test, use one consenting recipient and one test NDR. Store the following values as server secrets. The server never selects telephone numbers from uploaded records or HTTP parameters.

| Variable | Purpose |
| --- | --- |
| `TWILIO_ACCOUNT_SID` and `TWILIO_AUTH_TOKEN` | Account credentials for call creation and verification of the default Twilio signature |
| `TWILIO_FROM` and `VOICE_TEST_TO` | Approved caller ID and consenting test phone in E.164 format |
| `VOICE_ORIGIN` | Public HTTPS deployment origin without a trailing slash |
| `VOICE_TMS_API_KEY` and `VOICE_TEST_AWB` | Designated test tenant and shipment |
| `VOICE_CONSENT=confirmed` and `VOICE_ENABLED=true` | Explicitly enable dialing for that recipient after consent |

Redeploy and connect the designated tenant. Leave the shipment unanswered. The first reminder is due after 30 minutes. The next hour of silence sends it to the desk. During maintenance, an eligible test shipment less than three hours old can trigger one outbound [Twilio call](https://www.twilio.com/docs/voice/api/call-resource). The server reserves the attempt first, so a lost provider response cannot cause automatic redial. The phone conversation uses [speech and keypad input](https://www.twilio.com/docs/voice/twiml/gather). A customer can say STOP or press 9. Only a separate confirmation authorizes an action. Six response turns, three minutes of provider call time and a five-minute application expiry bound each attempt. No call recording is requested. Provider speech processing and [call charges](https://www.twilio.com/en-us/voice/pricing/in) apply. Check the account's geographic permissions, language support and verified destinations before testing. Disable `VOICE_ENABLED` and redeploy to turn off the adapter.

## Operations

- **Brand policies** sets greeting style, allowed languages and automated actions for each loaded brand. The first allowed language is the fallback. A conflicting open proposal goes to the desk. An already authorized pending write retains its original fields and key. Demo settings stay in browser storage. Connected settings are tenant scoped.
- **Write recovery** shows unconfirmed and rejected updates. In the demo, choose **Simulate a failed update**, then **Retry**. Live retries reuse the exact original idempotency key and payload. Automatic retries pause after five failed delivery cycles except opt-outs. An expired time slot is blocked. Check rejected or expired actions against dispatch before making a correction. A permanently rejected action cannot be replayed by the retry button.
- **Background processing** shows last import, last worker run and overdue tasks. The API keeps polling after the desk session expires. Disconnect explicitly to stop imports, automatic scan checks and voice eligibility. Existing reminder and write obligations remain scheduled. If the scheduler is late, inspect the Rescue timers workflow and run it manually. The dashboard also checks due reminders and pending writes when opened.

## Performance

Choose **Simulate carrier updates** in the demo to add fictional outcomes. In connected mode, use **Check TMS** on a resolved shipment. The worker first checks five minutes after acknowledgement and then about every six hours while polling, for up to 14 days. An unsuccessful read is deferred 15 minutes. Refreshing the same evidence does not increment counts.

The dashboard reports final returns divided by known final outcomes among acknowledged cases, the first observed next attempt following a reattempt action, and confirmed payments divided by links requested. A planned retry, return authorization or pending payment remains unverified. The sample TMS has no documented endpoint for producing final courier events, so unknown rates can remain blank. Terminal status and event names are mapped in `public/core/outcomes.mjs` and need confirmation with the production carrier. Freight avoided is a scenario using ₹150–₹200 per delivered recovery. A matched control group is needed for causal impact.
