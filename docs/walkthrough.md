# Walkthrough and rollout

## Three-minute demo

1. Open the demo inbox and choose the address issue. In Customer chat, reject the draft. Enter a corrected house number, landmark and pincode, then confirm. Verify the timeline and change in the rescue metric.
2. Create a Hindi or Tamil conversation. Ask for a Sunday slot. Show the date guard, then offer a valid day and slot.
3. Select an open chat and take over. Demonstrate that customer replies no longer trigger the agent. Send an operator reply, then resume. Test STOP on a separate case.
4. Use a disposable sandbox key for the live path. Open an AWB, copy the customer link into a second browser and confirm an action. Compare the local timeline to the TMS shipment. Run the lost-response test and show the unchanged key.
5. Open Performance. Explain why accepting a link is different from receiving payment and why an approved re-attempt still needs a delivery scan.

## If the ops head reports a wrong reschedule

“I’m sorry we sent the courier at the wrong time. I’ll put this shipment under desk control, check whether the courier has already been assigned, and ask dispatch to prevent another unnecessary run. I’ll compare the customer's words, the exact date and slot shown for confirmation, our stored request and the courier manifest. If they disagree, I’ll pause automatic scheduling for the affected cases. We’ll contact the customer through an allowed channel, get a fresh confirmation and have dispatch correct the existing booking. I’ll report how many shipments were affected and what we checked before resuming.”

The sandbox has no cancellation endpoint. Do not create a second booking as a repair. Escalate to dispatch and retain the first operation key for reconciliation. Diagnose date parsing, ambiguous consent, timezone conversion and a possible duplicate separately. Add a failing fixture before changing the parser. For STOP, suppress further outreach even during an incident.

## Week one

- Day 1. Agree on shipment cohorts, start with a single brand, verify eligibility against the open TMS feed and compare chat openings to the manual queue. Track the historical backlog separately.
- Days 2–3. Review every return and a sample of slot confirmations in all four languages. Measure reply rate, time to first contact, handoff backlog, validation failures and the difference between requested and booked slots.
- Days 4–7. Reconcile the next delivery scan, payment completion and matured RTOs. Compare with matched manual shipments. Track outbound cost and staff minutes per recovery. Expand only after resolving any incorrect booking, duplicate, privacy or opt-out failure.

## Design trade-offs

Local rules handle clear requests. Groq interprets delivery vocabulary for ambiguous requests and suggests structured fields. Only allowlisted words and a question category leave the service. The filter drops unknown words and skips sensitive inputs, which can increase clarification and handoffs. Shared request limits protect the free allowance and local rules continue when Groq is unavailable. Customer replies use reviewed phrases and a separate confirmation authorizes each proposed write. Polling recovers missing webhooks but spends request budget and can lag the courier. The browser chat makes the full workflow testable without a WhatsApp account. A production launch still needs channel approval and verified delivery receipts.
