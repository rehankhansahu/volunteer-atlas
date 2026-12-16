# Volunteer Atlas — Telegram & Activepieces Automation Guide

## Architecture

```text
Volunteer Atlas (Express API)
  ├── Application Approved / Rejected (REST & JSON-RPC)
  │     └── Kafka Producer (topic: volunteer.automation, key: tenantId)
  │           └── Kafka Consumer
  │                 ├── Signs payload with HMAC-SHA256 (x-atlas-signature + x-atlas-timestamp)
  │                 ├── Retries (exponential backoff, 10s timeout, SSRF-validated HTTPS URL)
  │                 └── POST -> Activepieces Flow 1 ("Atlas Application Status")
  │                               └── Telegram Bot -> Volunteer Chat
  │
  ├── Protected Reminder Feed (GET /api/v1/automation/reminders, header: x-automation-token)
  │     └── Activepieces Flow 2 ("Atlas Event Reminder", Schedule Asia/Karachi)
  │           └── Loop -> Telegram Bot -> Approved & Linked Volunteers (next 24h events)
  │
  └── Direct Account Linking (No Activepieces needed)
        └── Volunteer Dashboard ("Connect Telegram") -> https://t.me/<BotUsername>?start=<token>
              └── Telegram Bot Webhook (POST /api/v1/telegram/webhook, secret header verified)
                    └── Links users.telegram_chat_id + replies confirmation message
```

---

## Activepieces Free Cloud Flows

### Flow 1: `Atlas Application Status`
1. **Trigger:** `Catch Webhook` (copy the generated `https://cloud.activepieces.com/api/v1/webhooks/...` URL into `/admin/automation`).
2. **Optional Verification Step (`Code` / `Branch`):**
   - Verify `x-atlas-timestamp` is within 5 minutes and validate `x-atlas-signature` (`sha256=<hmac>`) against `${timestamp}.${rawBody}` using the organization's signing secret from `/admin/automation`.
3. **Action (`Telegram Bot` -> `Send Text Message`):**
   - **Chat ID:** `{{trigger.body.telegramChatId}}`
   - **Message Text (static template):**
     ```text
     Assalam o Alaikum {{trigger.body.volunteerName}}, aap ki application {{trigger.body.eventName}} ke liye {{trigger.body.status}} ho gayi hai.
     ```

### Flow 2: `Atlas Event Reminder`
1. **Trigger:** `Schedule` — Daily at `09:00` (`Asia/Karachi` timezone).
2. **Action 1 (`HTTP Request`):**
   - `GET https://volunteer-atlas-api.onrender.com/api/v1/automation/reminders`
   - Header: `x-automation-token: <AUTOMATION_SERVICE_TOKEN>`
3. **Action 2 (`Loop on Items`):** Iterate over `{{step_1.body.data}}`.
4. **Action 3 (`Telegram Bot` -> `Send Text Message`):**
   - **Chat ID:** `{{loop.item.telegramChatId}}`
   - **Message Text (static template):**
     ```text
     Reminder: Assalam o Alaikum {{loop.item.volunteerName}}, kal aap ka event "{{loop.item.eventName}}" ({{loop.item.eventDate}}) {{loop.item.venue}} par hai.
     ```

---

## Required Environment Variables (Render API)

| Variable | Purpose |
|---|---|
| `TELEGRAM_BOT_TOKEN` | Bot token from `@BotFather` |
| `TELEGRAM_BOT_USERNAME` | Bot username without `@` (used in `t.me` deep links) |
| `TELEGRAM_WEBHOOK_SECRET` | Random secret passed to Telegram `setWebhook` (`X-Telegram-Bot-Api-Secret-Token`) |
| `AUTOMATION_SERVICE_TOKEN` | Random service token protecting `GET /api/v1/automation/reminders` |
| `AUTOMATION_ENCRYPTION_KEY` | Random 32+ char key for AES-256-GCM encryption of per-tenant webhook signing secrets |

---

## Post-Submission Token Rotation Checklist
- Revoke/regenerate `TELEGRAM_BOT_TOKEN` via `@BotFather` (`/revoke`).
- Rotate `TELEGRAM_WEBHOOK_SECRET`, `AUTOMATION_SERVICE_TOKEN`, and `AUTOMATION_ENCRYPTION_KEY` on Render, then re-run `setWebhook` and regenerate tenant signing secrets in `/admin/automation`.
