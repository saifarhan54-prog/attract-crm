# WhatsApp booking bonus (X2)

This is an optional, text-only booking flow for the fictional Imperial Reserve project. The local simulator uses the isolated `attract-crm-whatsapp-demo` Compose project, database `attract_whatsapp_demo`, and loopback ports 15178 (UI) and 18007 (API). Its data volume is `attract-crm-whatsapp-demo_whatsapp-data`. It uses the same CRM intake, lead deduplication, qualification and visit booking services as staff workflows. Capacity is checked again when the buyer selects a slot; a full slot returns fresh alternatives. The simulator does not send WhatsApp messages.

## Run the local simulator

From the project root in PowerShell, with Docker Desktop running:

```powershell
./scripts/setup-whatsapp-demo.ps1
```

Open <http://127.0.0.1:15178/whatsapp>. The clearly marked simulator begins with a fictional buyer. For staff verification, sign in at <http://127.0.0.1:15178/> with the fictional seeded staff accounts using the local `.env.whatsapp-demo.staff` file, then open Buyers or Calendar. The setup script creates a separate database password in `.env.whatsapp-demo` and staff passwords in `.env.whatsapp-demo.staff`; it never prints them. Both files are ignored by Git. The dedicated stack can be stopped with:

```powershell
docker compose --env-file .env.whatsapp-demo -f compose.whatsapp.yaml -p attract-crm-whatsapp-demo stop
```

The feature is optional and disabled unless `WHATSAPP_ENABLED=true`; the demo Compose file sets only `WHATSAPP_SIMULATOR=true`. Do not add live Meta secrets to Compose or commit them.

## Connect a Meta test number yourself

This requires your own Meta developer account, a WhatsApp Business test number, an approved test recipient, and a temporary HTTPS callback URL. No account, number, public tunnel, or real message is created by this project. Keep `WHATSAPP_ENABLED` unset while exploring the local simulator.

1. In Meta's WhatsApp API setup, add your own phone as a test recipient and note the test phone number ID, app secret, temporary access token, and webhook verify token. Store these only in a private local environment or secret manager; do not paste them into chat or commit them.
2. Run this isolated API on a machine you control and expose only port 18007 through a temporary HTTPS tunnel you start yourself. Do not expose the staff UI or core API. The callback path is `/api/whatsapp/webhook`.
3. In your Meta app's WhatsApp webhook configuration, subscribe to the `messages` field and set the callback URL to `https://<your-temporary-host>/api/whatsapp/webhook`. Use the same private verify token in `WHATSAPP_VERIFY_TOKEN`.
4. Provide `WHATSAPP_ENABLED=true`, `WHATSAPP_APP_SECRET`, `WHATSAPP_PHONE_ID`, `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_GRAPH_VERSION` (for example the current version displayed by Meta), and `WHATSAPP_TEST_RECIPIENTS` (comma-separated country-code digits) only to the isolated API process. Restart that process, complete Meta's challenge verification, and confirm the registered test recipient is allowlisted.
5. Send a test message from the registered recipient to the Meta test number. Replies are text only. Stop the test by disabling `WHATSAPP_ENABLED`, removing the callback subscription, and closing your temporary tunnel.

The local fake-transport tests verify signature/reply handler logic and idempotent retry behavior without contacting Meta. They do not verify a real Meta app, number, token, callback subscription, tunnel, delivery status, template policy, rate limits, or production readiness. Meta can retry a webhook after our service has sent but before it records delivery; the persistent sent flag plus row lock prevents a simultaneous duplicate delivery, while exactly-once delivery cannot be guaranteed across a network failure at that boundary.
