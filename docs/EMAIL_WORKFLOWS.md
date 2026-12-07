# Email Workflows & Security Notifications

StackMatch integrates Nodemailer over authenticated Gmail SMTP (`backend/src/services/emailService.ts`) with responsive HTML and plain-text templates (`backend/src/services/emailTemplates.ts`) and SHA-256 single-use security tokens (`backend/src/services/tokenService.ts`).

---

## Supported Email Templates

| Trigger Event | Template ID | Security / Reliability Rules |
| :--- | :--- | :--- |
| User Registration / Resend Verification | `email-verification` | 256-bit random token stored as SHA-256 digest (`verifyTokenHash`), single-use, time-bounded. Unverified users cannot log in (`403 EMAIL_NOT_VERIFIED`). Resending invalidates prior tokens. |
| Forgot Password | `password-reset` | Generic `200 OK` HTTP response prevents email enumeration; single-use reset link expires in 30 minutes; rate-limited (`5 req / 15 min`). |
| Password Updated | `password-changed` | Dispatches confirmation alert and increments user `tokenVersion` to immediately invalidate all prior active JWT sessions. |
| Team Invitation | `team-invitation` | Dispatched only by verified project owners (`requireVerifiedEmail`); preview endpoint (`/invitations/validate`) exposes minimal metadata without leaking private plans. |
| Invitation Accepted | `account-notification` | Notifies the inviting project owner when an invited collaborator accepts workspace access. |
| AI Report Completed | `report-ready` | Subject `"Your StackMatch report is ready!"` with authenticated `/report/:reportId` link. Sent **only after** `store.createAndPersistReport` succeeds in MongoDB. |

---

## Delivery Guarantees & Failure Handling

- **HTML & CRLF Sanitization:** All user-controlled strings (names, project titles, emails) pass strict HTML entity escaping and CRLF header stripping before reaching SMTP headers or templates.
- **Transient Retry & Permanent Rejection:** Transient `4xx` SMTP responses (e.g., `451`) perform bounded retry, while permanent auth rejections (`535`) fail immediately without blind loops.
- **Persistence First on Reports:** If Gmail SMTP is unavailable or fails during `generate-plan`, the completed report remains safely stored in MongoDB with `notificationStatus: 'failed'`. Users can view the report immediately on the dashboard and trigger `POST /api/v1/reports/:reportId/retry-notification` without re-running AI inference.
- **Duplicate Prevention:** In-request `idempotencyKey` short-circuits duplicate `generate-plan` submissions cleanly in `~66ms`, and `retry-notification` refuses duplicate sends once `notificationStatus === 'sent'`.
