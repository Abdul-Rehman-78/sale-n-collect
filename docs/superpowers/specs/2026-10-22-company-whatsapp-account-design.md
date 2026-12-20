# Company WhatsApp account

**Date:** 2026-10-22
**Status:** Approved

## Locked product rules

- One `CompanyWhatsAppConnection` row per company. No row means the company admin manages it and sends use the platform Meta account.
- Company choice covers invites, welcome, document PDF, and collections. Signup OTP, password reset, password-changed, and the superadmin template test always use the platform environment credentials.
- A company’s own account is selected only after a Graph test succeeds. A failed first test leaves sends on the platform account and stores the entered credentials with a short failure message. After the source is `own`, a later failed test marks health as failing and those four sends stop. They do not fall back to the Amekit Sales and Collect number.
- `WHATSAPP_ENABLED` gates the platform account only. A ready company account still sends. `WHATSAPP_INVITES_ENABLED` gates platform invites only.
- The company’s WABA must already have `jadeedx_invite`, `erp_welcome`, and `erp_document_pdf` approved. Template names stay the platform names.
- No inbox, webhook, app secret, or verify token.

## Data model

PascalCase table `CompanyWhatsAppConnection`. RLS enabled, no browser policies, server access only. Dev migration `supabase/migrations/20261022120000_company_whatsapp_connection.sql`.

- `tenantId` primary key
- `managementMode`: `admin_managed` (default) or `superadmin_managed`
- `accountSource`: `platform` (default) or `own`
- `wabaId`, `phoneNumberId`, `displayPhoneNumber` — the company’s own number. A successful own-account test overwrites the display number when Meta returns one
- `accessTokenEncrypted`, `keyVersion`, `credentialFingerprint` — token encrypted with the existing AES-256-GCM helper and `LLM_SECRETS_ENCRYPTION_KEY`. The fingerprint is a SHA-256 of the token and is never returned to the browser
- `health`: `unknown`, `ready`, or `failing`, plus `failureCode`, `failureMessage`, `lastVerifiedAt` — these describe the active source
- `connectedByUserId`, `updatedBy`, `createdAt`, `updatedAt`

Switching the source back to `platform` keeps the stored company token. Health resets to `unknown` until the platform account is tested. The platform display number is loaded live for the summary and is not written into `displayPhoneNumber`. Remove saved Meta account clears the company credential fields and sets the source back to `platform`.

Platform sends do not require `health = ready`. They follow today’s env checks. Own-account sends require `health = ready` and a decryptable token.

## Access and screens

- Superadmin company page WhatsApp tab is the only place for the owner switch. That tab’s copy stays English.
- Company settings, Company details, shows a WhatsApp card under the profile form. New card copy uses `t()` in English, Roman Urdu, and اردو.
- `admin_managed`: company `admin` and superadmin can edit. Staff see source, number, and health only.
- `superadmin_managed`: company admin and staff see that same summary. Superadmin can edit, including while acting in the company.
- Edit permission is role-based. Staff keep `settings.company.update` for the profile and cannot change WhatsApp.
- Page loads never include the access token. Reveal checks the current password with `verifyUserPassword`. An empty token field on save keeps the stored ciphertext.

## Send path

`resolveCompanyWhatsAppSendingAccount(tenantId)` is used by invites, welcome, document PDF, and collections. Signup OTP, password reset, password-changed, and superadmin template tests do not pass a tenant into that resolver.

Graph test and send both use `v21.0`. Test is `GET /{phoneNumberId}` with the bearer token. Logs record tenant, source, template kind, and message id or Meta error code. They omit the token and phone number. A decrypt or storage failure on a company send becomes a skipped WhatsApp notice. Email still sends.

## Tests

Resolver, access, failed-first-test, and send-path routing are covered in unit tests. New `t()` keys stay in dictionary parity.
