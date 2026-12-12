# WhatsApp reliability rollout (draft)
- Verify old and new test recipients in Meta API Setup. A recipient is not a business sender ID.
- Retain the existing META_WA_PHONE_NUMBER_ID and token; only configure META_WA_ALLOWED_PHONE_NUMBER_IDS (comma-separated additional *business* IDs) if operating multiple business senders with the same authorized token.
- Review Render logs for sanitized HTTP and Meta error codes. Do not send the same financial message repeatedly while investigating.
- Signed webhook event and reply outbox entry share one DB transaction. A failed reply never replays the ledger operation. Transient errors retry; permanent errors are recorded. Crash recovery can resend a reply if Meta accepted the previous attempt before the DB update; transactions remain idempotent.
- Reply content and recipient are cleared after acceptance, permanent failure or expiry. Pending replies expire after 23 hours from receipt; no claim of guaranteed delivery.
- Monitor https://artha-n39x.onrender.com/api/health externally if using a free instance. A free instance can still sleep or restart. To eliminate idle spin-down choose a paid instance in Render after owner approval. Verify database expiry/backups separately. No hosting purchase or settings change is included.
- Verification pending: full npm test/build, PostgreSQL migration smoke, old/new recipient live test, status callback tests. Do not merge before verification.
