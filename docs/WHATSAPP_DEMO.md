# Shared CRM bonus simulation

Broker referrals and WhatsApp booking run inside the core CRM workspace. Both use the existing CRM database `attract` on `attract-crm_data`, with its fictional buyers, staff, project, units and calendar. Setup does not create or load another customer dataset. WhatsApp uses the normal intake, identity deduplication, qualification and booking services; it offers genuinely free future capacity and checks again when the buyer selects. Its local simulator sends no WhatsApp messages.

## Start the shared simulation

Run this in PowerShell from the project root (Docker Desktop must be running):

```powershell
./scripts/setup-bonuses.ps1
```

Open the core CRM at <http://127.0.0.1:5173/>. Open the WhatsApp text simulator at <http://127.0.0.1:5173/whatsapp>. Open the broker portal at <http://127.0.0.1:5173/broker>. Use `.env.staff` for staff passwords and `.env.broker` for broker passwords; those local files are ignored by Git and setup never prints their secrets. Existing core buyers are preserved. Setup seeds fictional buyers only when the core database has none.

Live WhatsApp is explicitly off in the core Compose configuration. The local simulator flag enables only the browser demo; it never sends Meta messages.

## Connect your own Meta test number later

This needs your Meta developer account, WhatsApp Business test number, approved test recipient, and a temporary HTTPS callback URL. No Meta account, tunnel, number or message is created by this project.

1. In Meta's WhatsApp API setup, add your own phone as a test recipient and note the test phone number ID, app secret and temporary access token. Choose a private webhook verify token. Keep all secrets in a local secret store; never paste them into chat or commit them.
2. Start the core CRM. Expose only API port 8001 through a temporary HTTPS tunnel you start and control. Do not expose the staff UI. The callback path is `/api/whatsapp/webhook`.
3. In the Meta app's WhatsApp webhook settings, subscribe to `messages`, set `https://<your-temporary-host>/api/whatsapp/webhook`, and enter the same verify token.
4. Live mode requires a deliberate change to the core Compose configuration to set `WHATSAPP_ENABLED=true`, plus `WHATSAPP_VERIFY_TOKEN`, `WHATSAPP_APP_SECRET`, `WHATSAPP_PHONE_ID`, `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_GRAPH_VERSION`, and `WHATSAPP_TEST_RECIPIENTS` for that API process. Do not enable it during the local CRM demo.
5. Send a test message from the approved recipient to the Meta test number. Disable the flag and close the tunnel when finished.

Fake-transport tests cover webhook signature and reply handling without contacting Meta. They do not verify a real Meta app, number, credentials, tunnel, callback subscription, delivery policy or production readiness. Exactly-once delivery cannot be guaranteed across a network failure after Meta accepts a reply but before our service records it as sent.
