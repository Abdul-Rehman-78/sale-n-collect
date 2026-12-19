# Collection Module — Complete QA Test Plan

**Feature:** Multi-Member Invoice Management & Centralized WhatsApp Delivery  
**Testing Type:** Functional, Integration, End-to-End, Negative, Security, Regression  
**Priority:** High  
**Total Test Cases:** 82  
**Execution Environment:** Staging / Test ERP  
**Status:** Ready for Execution — Not Yet Tested

---

# 1. Testing Objective

Verify that the Collection Module correctly supports:

1. Multiple members linked to one company or family.
2. Separate invoice generation for each member.
3. Separate tax return and invoice PDF management.
4. One centralized WhatsApp recipient for multiple members.
5. Independent WhatsApp messages for each invoice.
6. Bulk invoice sending.
7. Correct invoice-to-member-to-company mapping.
8. Accurate message delivery and audit tracking.
9. Proper handling of errors, invalid inputs, and unusual scenarios.
10. Preservation of existing Collection Module functionality.

**Most Important Rule:**

Multiple members can share one WhatsApp recipient, but their invoices, PDF documents, balances, payment statuses, and financial records must remain completely independent.

# 2. Test Environment & Sample Data

Before executing tests, create the following sample records.

## Company 1 — Jadeed X

| Field                | Value         |
| -------------------- | ------------- |
| Entity ID            | COMP-001      |
| Company              | Jadeed X      |
| WhatsApp             | +923001110001 |
| Centralized Delivery | Enabled       |
| Entity Type          | Company       |

**Members and invoices**

| Member ID | Name    | Invoice | Amount (PKR) |
| --------- | ------- | ------- | ------------ |
| M-001     | Bilal   | INV-001 | 15,000       |
| M-002     | Moiz    | INV-002 | 20,000       |
| M-003     | Dawood  | INV-003 | 25,000       |
| M-004     | Ibrahim | INV-004 | 30,000       |

Each member must also have a unique personal phone number and a separate test PDF containing their name and invoice ID.

## Company 2 — Alpha Traders

| Field                | Value         |
| -------------------- | ------------- |
| Entity ID            | COMP-002      |
| Company              | Alpha Traders |
| WhatsApp             | +923001110002 |
| Centralized Delivery | Disabled      |
| Member               | M-005 — Hamza |

## Family Group

| Field                | Value            |
| -------------------- | ---------------- |
| Entity ID            | FAM-001          |
| Name                 | Ahmed Family     |
| WhatsApp             | +923001110003    |
| Centralized Delivery | Enabled          |
| Members              | Sara, Ali, Ahmed |

## Additional Test Records

- One individual with no parent entity.
- One company with centralized delivery enabled but no WhatsApp number.
- One company with an invalid WhatsApp number.
- One member with multiple invoices.
- One cancelled invoice.
- One draft invoice.
- One invoice missing its PDF.
- One company belonging to another ERP tenant, if the ERP supports multi-tenancy.
- An authorized Admin, Collection Operator, and read-only user.

All phone numbers are illustrative test fixtures. Use controlled WhatsApp sandbox recipients or a mock provider, not real customer numbers.

# 3. Test Case Priority Definitions

| Priority      | Meaning                                                                                            |
| ------------- | -------------------------------------------------------------------------------------------------- |
| P0 — Critical | Financial integrity, recipient privacy, incorrect routing, duplicate dispatch, major functionality |
| P1 — High     | Important business flows, validation, recovery, permissions                                        |
| P2 — Medium   | Usability, uncommon cases, noncritical improvements                                                |

---

# 4. Test Suite A — Parent Entity & Member Management

### TC-001 — Create Parent Company

**Priority:** P0

**Steps:**

1. Open Collection Module.
2. Create a new parent entity called Jadeed X.
3. Select entity type Company.
4. Enter its official WhatsApp number.
5. Enable centralized delivery.
6. Save and reopen the record.

**Expected Result:**

- Company is created successfully.
- Unique entity ID is generated.
- Entity type, WhatsApp number, and centralized delivery settings persist correctly.

### TC-002 — Add Multiple Members to One Company

**Priority:** P0

**Steps:**

1. Open Jadeed X.
2. Add Bilal, Moiz, Dawood, and Ibrahim.
3. Save.
4. Reopen the company and each member.

**Expected Result:**

- All four members appear under Jadeed X.
- Each member has a unique ID.
- All members reference the same parent company.
- Member financial records remain separate.

### TC-003 — Link Existing Member to Parent

**Priority:** P1

**Steps:**

1. Create an independent member with an existing invoice.
2. Link that member to Jadeed X.
3. Open the original invoice.

**Expected Result:**

- The existing member is linked successfully.
- Previous invoices are preserved.
- No duplicate member record is created.
- Future centralized routing follows Jadeed X settings.

### TC-004 — Update Parent WhatsApp Number

**Priority:** P0

**Steps:**

1. Change Jadeed X's WhatsApp number.
2. Save.
3. Open a new invoice dispatch.
4. Inspect the resolved recipient.

**Expected Result:**

- New dispatches use the updated official number.
- The previous number is not silently used.
- Existing invoices remain unchanged.

### TC-005 — Unlink a Member

**Priority:** P1

**Steps:**

1. Unlink Moiz from Jadeed X.
2. Reopen Moiz's records.
3. Attempt a new invoice dispatch.

**Expected Result:**

- Moiz is no longer associated with Jadeed X.
- Historical invoices are retained.
- New dispatches use the appropriate individual routing rule.
- No orphaned or corrupted records are created.

### TC-006 — Transfer Member to Another Parent

**Priority:** P1

**Steps:**

1. Move Bilal from Jadeed X to Alpha Traders.
2. Verify the active parent relationship.
3. Create a new invoice.

**Expected Result:**

- Bilal has the correct new parent.
- New invoices follow Alpha Traders' routing configuration.
- Historical records retain accurate ownership and audit information.

### TC-007 — Duplicate Member Names

**Priority:** P1

**Steps:**

1. Create two members named Bilal under the same company.
2. Assign unique member IDs and different invoices.
3. Generate and send both invoices.

**Expected Result:**

- Members are distinguished by unique IDs.
- Documents and delivery logs are correctly associated.
- No data mixing occurs due to identical names.

### TC-008 — Parent Entity Deactivation

**Priority:** P1

**Steps:**

1. Deactivate a parent entity with linked members.
2. Open existing invoices.
3. Attempt new member associations and sends.

**Expected Result:**

- Existing financial records remain accessible to authorized users.
- New operations follow documented inactive-entity restrictions.
- The system never silently sends using stale or unrelated parent details.

---

# 5. Test Suite B — WhatsApp Recipient Routing

### TC-009 — Centralized Routing Enabled

**Priority:** P0

**Steps:**

1. Confirm centralized delivery is enabled for Jadeed X.
2. Select Bilal's invoice.
3. Initiate WhatsApp dispatch.
4. Inspect the provider request or message log.

**Expected Result:**

- Recipient is Jadeed X's official WhatsApp number.
- Bilal's personal number is not used.

### TC-010 — Family Group Centralized Routing

**Priority:** P0

**Steps:**

1. Select invoices for Sara, Ali, and Ahmed.
2. Dispatch each invoice.
3. Inspect recipients.

**Expected Result:**

- All three invoices target Ahmed Family's configured number.
- Each remains a separate dispatch.

### TC-011 — Centralized Routing Disabled

**Priority:** P0

**Steps:**

1. Open Alpha Traders.
2. Confirm centralized delivery is disabled.
3. Send Hamza's invoice.

**Expected Result:**

- The invoice is routed to Hamza's individual WhatsApp number.
- Alpha Traders' number is not automatically used.

### TC-012 — Member Without Parent Entity

**Priority:** P0

**Steps:**

1. Select an independent member.
2. Generate an invoice.
3. Dispatch via WhatsApp.

**Expected Result:**

- Existing individual recipient behavior works.
- The system does not require a parent company.

### TC-013 — Missing Parent WhatsApp Number

**Priority:** P0

**Steps:**

1. Enable centralized delivery for a company.
2. Leave the official number blank.
3. Attempt invoice dispatch.

**Expected Result:**

- Dispatch is blocked.
- A clear missing-number error appears.
- The system does not silently fall back to the member number.
- No provider message is created.

### TC-014 — Invalid Parent WhatsApp Number

**Priority:** P0

**Steps:**

1. Enter an invalid recipient such as `abc123`.
2. Save or attempt sending.

**Expected Result:**

- Invalid input is rejected before dispatch.
- The system provides actionable validation feedback.
- No message reaches the provider.

### TC-015 — Phone Number Normalization

**Priority:** P1

**Steps:**

1. Enter supported local or international number formats.
2. Save.
3. Inspect the final provider destination.

**Expected Result:**

- Numbers are normalized according to the configured country and provider rules.
- Country codes and significant leading digits are handled correctly.
- No unintended destination is produced.

### TC-016 — Explicit Individual Recipient Override

**Priority:** P1

**Steps:**

1. Open a member of Jadeed X.
2. Select individual delivery, if the user has permission.
3. Send the invoice.

**Expected Result:**

- The authorized override uses the selected individual number.
- The override is visible and recorded in the audit log.
- The normal parent default is not permanently changed.

### TC-017 — Explicit Parent Recipient Selection

**Priority:** P1

**Steps:**

1. Open an invoice for a linked member.
2. Select parent delivery.
3. Send.

**Expected Result:**

- Parent number is used.
- Recipient preview matches the actual provider destination.

### TC-018 — Updated Recipient Used in New Dispatch

**Priority:** P0

**Steps:**

1. Send one invoice to the current company number.
2. Change the company number.
3. Generate a second invoice and send it.
4. Compare logs.

**Expected Result:**

- First dispatch retains its historical recipient.
- Second dispatch uses the updated number.
- Previous audit records are not overwritten.

### TC-019 — Different Companies, Different Recipients

**Priority:** P0

**Steps:**

1. Select one invoice from Jadeed X.
2. Select one invoice from another company with centralized delivery enabled.
3. Send both.

**Expected Result:**

- Each invoice is routed to its own parent entity's configured number.
- No cross-company recipient mixing occurs.

### TC-020 — Configuration Changed During Pending Dispatch

**Priority:** P1

**Steps:**

1. Queue an invoice dispatch.
2. Change the parent WhatsApp number or routing setting before processing.
3. Process the queued item.

**Expected Result:**

- The system applies a consistent, documented recipient-resolution policy.
- The recipient shown during final confirmation agrees with the actual recipient, or the changed configuration triggers revalidation.
- No silent misrouting occurs.

---

# 6. Test Suite C — Invoice & PDF Generation

### TC-021 — Generate Four Independent Invoices

**Priority:** P0

**Steps:**

1. Generate invoices for Bilal, Moiz, Dawood, and Ibrahim.
2. Open each invoice.
3. Compare IDs, amounts, and ownership.

**Expected Result:**

- Four distinct invoice records exist.
- Each contains the correct member data.
- Expected amounts are PKR 15,000, 20,000, 25,000, and 30,000 respectively.

### TC-022 — Generate Four Independent PDFs

**Priority:** P0

**Steps:**

1. Generate a PDF for each of the four invoices.
2. Open or extract text from each PDF.
3. Compare the member names, invoice numbers, and amounts.

**Expected Result:**

- Four separate valid PDFs exist.
- Each PDF matches its member and invoice.
- No other member's financial data appears unintentionally.

### TC-023 — Multiple Invoices for Same Member

**Priority:** P0

**Steps:**

1. Create two invoices for Bilal.
2. Assign different invoice IDs and amounts.
3. Generate PDFs for both.

**Expected Result:**

- Both invoices are retained separately.
- Both PDFs contain the correct invoice-specific data.
- Both remain associated with Bilal.

### TC-024 — Separate Tax Return Attachments

**Priority:** P0

**Steps:**

1. Upload unique tax return PDFs for all four Jadeed X members.
2. Associate each document with its member.
3. Open the attachment mapping on each invoice.

**Expected Result:**

- Bilal's invoice references Bilal's applicable document.
- Other invoices reference their respective documents.
- No cross-member attachment is included.

### TC-025 — Missing Required PDF

**Priority:** P1

**Steps:**

1. Create an invoice with a missing required attachment.
2. Attempt to send it.

**Expected Result:**

- System prevents an incomplete dispatch when the attachment is required.
- A clear error identifies the missing file.
- Other valid invoices remain sendable.

### TC-026 — Draft Invoice Dispatch

**Priority:** P0

**Steps:**

1. Save an invoice as Draft.
2. Attempt sending through single and bulk dispatch.

**Expected Result:**

- The system enforces its defined eligible-invoice status rules.
- If drafts are not approved for sending, no WhatsApp request is generated.

### TC-027 — Cancelled / Voided Invoice

**Priority:** P0

**Steps:**

1. Cancel a previously created invoice.
2. Attempt sending or including it in bulk dispatch.

**Expected Result:**

- Cancelled invoices cannot be presented as active payable invoices.
- Existing cancellation controls are respected.
- Historical records remain intact.

### TC-028 — Regenerate PDF After Editing Draft

**Priority:** P1

**Steps:**

1. Create an editable draft with an amount of PKR 15,000.
2. Change it to PKR 18,000.
3. Regenerate the PDF.
4. Inspect the attachment used for sending.

**Expected Result:**

- The current document reflects the latest saved amount.
- The obsolete draft PDF is not mistakenly dispatched.

### TC-029 — Invoice Dispatch Must Not Modify Financial Amounts

**Priority:** P0

**Steps:**

1. Record invoice total, paid amount, outstanding balance, and financial status.
2. Dispatch the invoice through WhatsApp.
3. Recheck all values.

**Expected Result:**

- WhatsApp delivery does not alter financial totals, payment status, or outstanding balances.

### TC-030 — Invoice Identification Must Use Unique IDs

**Priority:** P1

**Steps:**

1. Create invoices with similar names or display references where permitted.
2. Generate PDFs and delivery records.
3. Compare their internal associations.

**Expected Result:**

- Internal immutable IDs determine document ownership.
- Similar display references do not cause incorrect attachments or recipients.

---

# 7. Test Suite D — Individual WhatsApp Dispatch

### TC-031 — Successful Single Invoice Dispatch

**Priority:** P0

**Steps:**

1. Select Bilal's valid invoice.
2. Choose Send via WhatsApp.
3. Confirm the recipient and attachment.
4. Send.

**Expected Result:**

- One provider request is generated.
- It targets Jadeed X's official number.
- It contains Bilal's invoice and correct PDF.
- A dispatch record is created.

### TC-032 — Message Identifies Correct Member

**Priority:** P0

**Steps:**

1. Send Moiz's invoice.
2. Inspect the message content.

**Expected Result:**

- Message identifies Jadeed X, Moiz, and INV-002.
- Amount is PKR 20,000.
- No other member's invoice details are inserted.

### TC-033 — Send With Required Attachment

**Priority:** P0

**Steps:**

1. Send an invoice with its configured invoice/tax-return attachments.
2. Inspect provider payloads and retrievable media.

**Expected Result:**

- Required attachments are present and readable.
- Each attachment belongs to the correct member.
- Attachment links or IDs reference the correct files.

### TC-034 — WhatsApp Template Variable Validation

**Priority:** P1

**Steps:**

1. Prepare a valid invoice message template.
2. Generate a message using member, parent, amount, and date variables.
3. Inspect rendered content.

**Expected Result:**

- All expected variables are substituted correctly.
- No unresolved placeholders or another member's values remain.
- Message conforms to the configured provider template.

### TC-035 — Special Characters in Names

**Priority:** P1

**Steps:**

1. Create a member with Urdu text, Unicode characters, and punctuation in their name.
2. Generate the invoice and WhatsApp message.

**Expected Result:**

- Name is correctly rendered in the invoice PDF and WhatsApp message.
- Encoding does not corrupt or alter other message fields.

### TC-036 — Duplicate Manual Send Confirmation

**Priority:** P1

**Steps:**

1. Successfully send an invoice.
2. Select Send again.

**Expected Result:**

- The system distinguishes an intentional resend from accidental duplicate submission.
- A deliberate resend requires appropriate user action.
- Both dispatch attempts are individually auditable.

### TC-037 — Delivery Status Lifecycle

**Priority:** P0

**Steps:**

1. Queue a test invoice.
2. Simulate provider acceptance.
3. Simulate delivered status via provider webhook.
4. Observe the UI and audit log.

**Expected Result:**

- Pending changes to Sent only after provider acceptance.
- Delivered is recorded only on a corresponding provider delivery event.
- Financial invoice status remains independent.

### TC-038 — Single Send Audit Verification

**Priority:** P0

**Steps:**

1. Send Ibrahim's invoice.
2. Open delivery history.
3. Inspect metadata.

**Expected Result:**

- Log records invoice ID, member ID, parent entity, recipient, timestamp, initiating user, provider message ID when available, and dispatch result.

---

# 8. Test Suite E — Bulk Invoice Dispatch

### TC-039 — Send All Four Jadeed X Invoices

**Priority:** P0

**Steps:**

1. Select INV-001 through INV-004.
2. Initiate bulk WhatsApp dispatch.
3. Confirm the action.
4. Inspect all provider requests.

**Expected Result:**

- Exactly four individual dispatch requests are generated.
- All four use Jadeed X's official number.
- Each contains the corresponding member's information and documents.
- No invoice is merged with another.

### TC-040 — Family Group Bulk Dispatch

**Priority:** P0

**Steps:**

1. Select invoices for Sara, Ali, and Ahmed.
2. Perform bulk send.

**Expected Result:**

- Three independent WhatsApp requests are generated.
- All target the configured family number.

### TC-041 — Bulk Dispatch Across Multiple Companies

**Priority:** P0

**Steps:**

1. Select invoices from two centrally configured companies.
2. Execute a bulk send.
3. Check every recipient.

**Expected Result:**

- Each invoice is sent to its own company number.
- Grouping does not override individual invoice ownership.

### TC-042 — Multiple Invoices for Same Member

**Priority:** P0

**Steps:**

1. Create three separate invoices for Bilal.
2. Select all three.
3. Bulk send.

**Expected Result:**

- Three independent invoice messages are generated.
- All target the correct Jadeed X number.
- Each retains its own invoice number, amount, and PDF.

### TC-043 — Partial Bulk Send Failure

**Priority:** P0

**Steps:**

1. Select four invoices.
2. Configure the test provider to accept three requests and reject one.
3. Execute bulk send.

**Expected Result:**

- Three invoices are recorded as successfully accepted.
- The rejected invoice is recorded as Failed.
- Successful requests are not marked failed or retried unnecessarily.

### TC-044 — Duplicate Bulk Submission

**Priority:** P0

**Steps:**

1. Select four invoices.
2. Double-click Send or submit the same request twice rapidly.
3. Inspect provider requests.

**Expected Result:**

- Only one unintended dispatch per invoice is produced.
- Duplicate submissions are blocked or safely deduplicated.

### TC-045 — Bulk Send With Invalid Invoice

**Priority:** P1

**Steps:**

1. Select three valid invoices and one with missing required information.
2. Start bulk dispatch.

**Expected Result:**

- Invalid invoice is clearly identified.
- System either rejects the batch before sending or processes eligible invoices with an explicit per-item result.
- No incomplete or misrouted message is sent.

### TC-046 — Large Bulk Invoice Batch

**Priority:** P1

**Steps:**

1. Generate 100 test invoices across multiple members.
2. Select and bulk send.
3. Inspect the job, requests, and resulting statuses.

**Expected Result:**

- Every eligible invoice is processed once.
- No documents or recipients are mixed.
- Application remains responsive.
- Rate limits and provider constraints are respected.

### TC-047 — Selection Persistence and Filters

**Priority:** P1

**Steps:**

1. Select invoices.
2. Apply search, sorting, or pagination.
3. Review the selected count.
4. Dispatch the confirmed selection.

**Expected Result:**

- The actual sent set matches the confirmed selection.
- Hidden, filtered, or unselected invoices are not accidentally included.

### TC-048 — Bulk Progress and Final Summary

**Priority:** P1

**Steps:**

1. Send a batch containing successful and failed requests.
2. Observe UI progress.
3. Reopen the final result.

**Expected Result:**

- UI displays accurate processed, accepted, pending, and failed counts.
- Counts reconcile to the selected invoice total.
- Failures can be identified individually.

---

# 9. Test Suite F — Errors, Retries & Edge Cases

### TC-049 — WhatsApp Provider Unavailable

**Priority:** P0

**Steps:**

1. Make the mock WhatsApp provider unavailable.
2. Attempt dispatch.

**Expected Result:**

- User receives an appropriate error or pending status.
- No false Sent or Delivered state is recorded.
- The request remains recoverable according to retry policy.

### TC-050 — Provider Request Timeout

**Priority:** P0

**Steps:**

1. Simulate a provider timeout.
2. Observe the dispatch state.
3. Trigger the configured recovery process.

**Expected Result:**

- The system records an uncertain or failed outcome correctly.
- It does not assume provider acceptance.
- Recovery avoids unintended duplicate messages.

### TC-051 — Provider Accepted, Response Lost

**Priority:** P0

**Steps:**

1. Configure provider to accept the message.
2. Drop the response to the ERP.
3. Trigger retry or reconciliation.

**Expected Result:**

- The agent verifies idempotency or provider-message reconciliation.
- A single logical send is not accidentally duplicated.
- Uncertain outcomes are distinguishable from confirmed failures.

### TC-052 — Provider Rate Limit

**Priority:** P1

**Steps:**

1. Simulate HTTP 429 / provider rate limiting.
2. Send a batch.

**Expected Result:**

- Retry policy respects the provider's permitted retry interval.
- Messages are not lost.
- The system avoids uncontrolled retry loops.

### TC-053 — Temporary Provider Server Error

**Priority:** P1

**Steps:**

1. Simulate temporary server errors.
2. Observe retry handling.
3. Restore provider availability.

**Expected Result:**

- Transient errors are retried within configured limits.
- Successful recovery produces accurate status and audit records.

### TC-054 — Permanent Recipient Rejection

**Priority:** P0

**Steps:**

1. Configure the provider to reject a destination permanently.
2. Attempt invoice dispatch.

**Expected Result:**

- Dispatch is marked Failed with a useful reason.
- No unsafe recipient fallback is attempted.
- Permanent errors are not retried indefinitely.

### TC-055 — Duplicate Delivery Webhook

**Priority:** P1

**Steps:**

1. Deliver the same provider webhook twice.
2. Inspect dispatch status and audit entries.

**Expected Result:**

- Duplicate events are handled idempotently.
- Status and counters remain accurate.
- No duplicate customer messages are generated.

### TC-056 — Out-of-Order Webhook Events

**Priority:** P1

**Steps:**

1. Simulate Delivered followed by an older Sent event.
2. Inspect the resulting status.

**Expected Result:**

- Delivered is not incorrectly downgraded.
- Status progression follows valid event ordering.

### TC-057 — Webhook for Unknown Message ID

**Priority:** P1

**Steps:**

1. Send a webhook using an unknown provider message ID.
2. Inspect dispatch records.

**Expected Result:**

- Unknown event does not update another invoice's dispatch.
- The event is rejected or safely logged for investigation.

### TC-058 — Invalid Webhook Authentication

**Priority:** P0

**Steps:**

1. Submit a webhook with invalid authentication or signature.
2. Inspect delivery records.

**Expected Result:**

- Untrusted webhook is rejected.
- No dispatch status is modified.

### TC-059 — Application Restart During Bulk Processing

**Priority:** P0

**Steps:**

1. Start a multi-invoice dispatch.
2. Restart the worker or simulate interruption.
3. Resume processing.

**Expected Result:**

- Completed sends are not duplicated.
- Remaining items are resumed or safely recoverable.
- Final counts remain accurate.

### TC-060 — Concurrent Changes to Same Member or Recipient

**Priority:** P1

**Steps:**

1. Open the same parent/member in two sessions.
2. Modify its number or relationship in one session.
3. Attempt dispatch using stale information in the other.

**Expected Result:**

- Recipient changes are revalidated or consistently versioned.
- No invoice is silently sent to an incorrect stale destination.

---

# 10. Test Suite G — Security & Data Integrity

### TC-061 — Cross-Company Data Isolation

**Priority:** P0

**Steps:**

1. Open Jadeed X.
2. Inspect available members and invoices.
3. Attempt to access invoices belonging to another company without authorization.

**Expected Result:**

- Parent relationships do not expose unrelated financial records.
- Cross-company data access follows existing authorization controls.

### TC-062 — Multi-Tenant Isolation

**Priority:** P0

**Steps:**

1. Create companies in two different ERP tenants, if supported.
2. Attempt to access or dispatch another tenant's invoices.

**Expected Result:**

- Tenant data is isolated.
- No cross-tenant invoice, PDF, or WhatsApp recipient can be accessed or used.

### TC-063 — Unauthorized User Attempts Bulk Send

**Priority:** P0

**Steps:**

1. Log in as a user without dispatch permission.
2. Attempt single and bulk send, including direct API calls where available.

**Expected Result:**

- Operations are denied at the server.
- No provider requests are generated.

### TC-064 — Unauthorized Parent Number Modification

**Priority:** P0

**Steps:**

1. Log in as a read-only user.
2. Attempt to update the official company WhatsApp number.

**Expected Result:**

- Modification is denied.
- Original number remains unchanged.
- No unauthorized routing configuration is accepted.

### TC-065 — Invoice ID Tampering

**Priority:** P0

**Steps:**

1. Prepare a valid dispatch request.
2. Replace the invoice/member ID with an unauthorized record.
3. Submit.

**Expected Result:**

- Server validates actual invoice ownership and access.
- Unauthorized dispatch is rejected.
- The system does not trust client-supplied parent or recipient IDs.

### TC-066 — Wrong PDF Attachment Injection

**Priority:** P0

**Steps:**

1. Prepare Bilal's invoice dispatch.
2. Attempt to associate Moiz's PDF through manipulated request data.

**Expected Result:**

- Invalid invoice-to-file association is rejected.
- No cross-member PDF is delivered.

### TC-067 — Authorized Shared Number Handling

**Priority:** P1

**Steps:**

1. Create a parent number without the required authorization/recipient acknowledgement, if such controls exist.
2. Attempt configuration or sending.

**Expected Result:**

- Configured recipient authorization requirements are enforced.
- The system does not silently bypass privacy controls for tax documents.

### TC-068 — Sensitive Information in Logs and URLs

**Priority:** P1

**Steps:**

1. Generate and send invoices containing confidential financial details.
2. Inspect application logs, error logs, and document URLs.

**Expected Result:**

- Sensitive details and credentials are not unnecessarily exposed.
- Document access requires appropriate authorization or securely scoped links.
- Provider credentials are never exposed in UI or logs.

---

# 11. Test Suite H — Import, Cleanup & Existing Data

**Safety Requirement:** These tests must run in an isolated test database or an explicitly authorized staging environment. The agent must never delete production data automatically.

### TC-069 — Backup Before Cleanup

**Priority:** P0

**Steps:**

1. Capture existing record counts and sample references.
2. Create a database/file backup.
3. Verify backup completeness and restore capability.

**Expected Result:**

- Backup exists and is verifiable.
- Destructive operations are blocked until authorization and backup checks are satisfied.

### TC-070 — Authorized Existing Data Removal

**Priority:** P0

**Steps:**

1. Confirm the authorized deletion scope.
2. Remove designated test records.
3. Inspect unrelated modules and configuration.

**Expected Result:**

- Only authorized records are removed.
- Unrelated users, settings, integrations, and financial data remain intact.
- Deletion operations are auditable.

### TC-071 — Valid Data File Import

**Priority:** P0

**Steps:**

1. Upload a valid test file.
2. Execute import.
3. Verify companies, members, numbers, and invoice mappings.

**Expected Result:**

- Supported records are imported successfully.
- Parent/member relationships are correct.
- Imported member data remains independent.

### TC-072 — Duplicate Records During Import

**Priority:** P1

**Steps:**

1. Import a file containing duplicate members or repeated unique IDs.
2. Inspect imported results.

**Expected Result:**

- Duplicate records are rejected, merged, or identified according to documented import rules.
- No silent accidental duplicate accounts or invoices are created.

### TC-073 — Missing Parent Reference During Import

**Priority:** P1

**Steps:**

1. Import a member with a nonexistent parent ID.
2. Inspect validation results.

**Expected Result:**

- Invalid relationship is reported.
- No silent reassignment to another company occurs.
- No invalid foreign-key relationship is retained.

### TC-074 — Invalid Data File

**Priority:** P1

**Steps:**

1. Upload malformed or unsupported file content.
2. Attempt import.

**Expected Result:**

- Upload/import is rejected safely.
- Validation errors identify the problem.
- Existing valid records are not corrupted.

### TC-075 — Import Interrupted or Repeated

**Priority:** P1

**Steps:**

1. Simulate interruption during import.
2. Retry the same file.
3. Compare record counts and IDs.

**Expected Result:**

- No unintended duplicate imports occur.
- Failed imports are rolled back or clearly reported as partial, according to documented transactional rules.
- Imported records reconcile correctly.

---

# 12. Test Suite I — Existing Functionality & Regression

### TC-076 — Existing Individual Collection Workflow

**Priority:** P0

**Steps:**

1. Create an invoice for an unlinked individual.
2. Generate its PDF.
3. Send using the existing individual WhatsApp workflow.

**Expected Result:**

- Previous single-client functionality continues working.
- No parent association is required.

### TC-077 — Existing Invoice Calculations

**Priority:** P0

**Steps:**

1. Create invoices with amounts, discounts, and taxes as supported by the Collection Module.
2. Calculate totals before and after enabling parent associations.

**Expected Result:**

- Financial calculations remain unchanged.
- Parent linking and WhatsApp routing do not alter financial values.

### TC-078 — Existing Invoice Templates

**Priority:** P1

**Steps:**

1. Generate invoices using the existing PDF template.
2. Compare the output with the pre-change behavior.

**Expected Result:**

- Existing styling and essential invoice fields remain correct.
- New member/parent data is included only where required.

### TC-079 — Existing Collection Records and History

**Priority:** P0

**Steps:**

1. Open historical invoices and collection/payment records.
2. Link a member to a parent.
3. Recheck historical records.

**Expected Result:**

- Existing payment history, balances, and invoice ownership remain accurate.
- No prior transactions are lost or reassigned incorrectly.

### TC-080 — UI Functionality Across Supported Screens

**Priority:** P2

**Steps:**

1. Open company/member pages, invoice lists, recipient preview, and bulk dispatch screen.
2. Test supported desktop/mobile layouts.

**Expected Result:**

- Relevant fields, buttons, and statuses remain visible and usable.
- No blocking layout or validation issues occur.

### TC-081 — Search, Filtering & Pagination

**Priority:** P1

**Steps:**

1. Search for invoices by company, member, invoice number, and supported status.
2. Apply filters and pagination.

**Expected Result:**

- Correct records are returned.
- Search/filter actions do not change invoice ownership or dispatch selection unexpectedly.

### TC-082 — Final Complete End-to-End Business Flow

**Priority:** P0

**Steps:**

1. Create Jadeed X.
2. Configure its official WhatsApp number.
3. Add Bilal, Moiz, Dawood, and Ibrahim.
4. Enter separate financial and tax return details.
5. Generate four independent invoices.
6. Generate and attach the four correct PDFs.
7. Select all four invoices.
8. Execute bulk WhatsApp sending.
9. Inspect provider requests, message content, attachments, and recipient numbers.
10. Process provider delivery acknowledgements.
11. Inspect audit logs.
12. Reopen all original invoices and verify amounts and statuses.

**Expected Result:**

- Exactly four separate invoice messages are initiated.
- All four use Jadeed X's official WhatsApp number.
- Each message has the correct invoice and member details.
- Each PDF corresponds to its respective member.
- No invoice data or attachment crosses member boundaries.
- Delivery statuses reconcile with provider events.
- Financial balances remain unchanged.
- All four dispatches have individual audit records.

**This is the primary business acceptance test.**

---

# 13. Agent Execution Instructions

The QA agent must follow this workflow.

## Phase 1 — Application Discovery

1. Inspect the existing ERP and Collection Module.
2. Locate company/customer/member management.
3. Identify invoice generation, tax PDF attachment, and WhatsApp dispatch interfaces.
4. Identify relevant APIs, database relationships, and WhatsApp provider integrations where available.
5. Map these test cases to actual application controls.
6. Report missing features instead of assuming they already exist.

Do not invent API routes, fields, statuses, or application capabilities.

## Phase 2 — Test Data Setup

1. Use an isolated test environment.
2. Create the prescribed company, family, member, and invoice fixtures.
3. Create unique PDFs with easily verifiable member/invoice identifiers.
4. Connect a WhatsApp test provider or mock.
5. Configure deterministic provider responses for success, failure, timeout, and webhook tests.
6. Record initial database/fixture state.

## Phase 3 — Automated Execution

For every test case:

1. Establish required preconditions.
2. Execute the described user actions through UI or API.
3. Inspect UI results.
4. Verify persisted records where authorized.
5. Verify document content and attachment ownership.
6. Verify the WhatsApp provider request.
7. Verify recipient number, message content, and invoice identity.
8. Inspect audit records.
9. Compare results against expected behavior.
10. Capture evidence and record Pass/Fail/Blocked.

**Important:** A successful HTTP response is not sufficient proof of correct functionality. The agent must verify actual business data, ownership, recipient routing, and document associations.

## Phase 4 — Regression

After fixes, rerun all previously failed tests, plus related routing, financial integrity, and end-to-end scenarios.

---

# 14. Mandatory Evidence for Each Test

Each automated test result must include:

| Field             | Required Information                                  |
| ----------------- | ----------------------------------------------------- |
| Test Case ID      | TC-001 to TC-082                                      |
| Priority          | P0, P1, or P2                                         |
| Status            | PASS / FAIL / BLOCKED / NOT RUN                       |
| Actual Result     | What the application actually did                     |
| Expected Result   | What should have happened                             |
| Screenshots       | For UI-related verification                           |
| API Evidence      | Request/response data with sensitive fields redacted  |
| Database Evidence | Relevant IDs and resulting state, where accessible    |
| WhatsApp Evidence | Recipient, provider request ID, attachment and status |
| Error Details     | Error or failure explanation                          |
| Bug Reference     | Defect ID when failed                                 |

Every FAIL must include clear reproduction steps and evidence.

**Do not mark a test PASS if the relevant condition was not actually verified.**

---

# 15. Mandatory Assertions for Automated Tests

For the primary Jadeed X bulk-send scenario, the agent must verify all the following:

- Number of selected invoices = 4
- Number of intended dispatches = 4
- Number of successful provider submissions = 4 (in the successful test scenario)
- Number of unique invoice IDs in dispatched messages = 4
- Number of member identities represented = 4
- Number of distinct recipient numbers = 1
- Recipient for all four = Jadeed X official WhatsApp number
- Incorrect recipient count = 0
- Cross-member attachment count = 0
- Unintended duplicate dispatch count = 0
- Missing dispatch audit records = 0
- Financial record changes caused by sending = 0

For delivery confirmation, the agent must additionally verify the individual provider acknowledgements; acceptance by the provider alone must not be reported as confirmed recipient delivery.

# 16. Bug Severity Rules

| Severity | Example                                                                                             |
| -------- | --------------------------------------------------------------------------------------------------- |
| Critical | Invoice sent to wrong WhatsApp number; wrong member's PDF; unauthorized financial document exposure |
| Critical | Duplicate unintended financial-document dispatch or corrupted financial records                     |
| High     | Bulk send fails; parent routing is incorrect; invoice not sent; invalid status handling             |
| High     | Data import damages parent/member relationships                                                     |
| Medium   | Missing validation message, inaccurate display, recoverable UI issue                                |
| Low      | Cosmetic spacing or minor visual alignment                                                          |

# 17. Final QA Report Requirements

After test execution, produce:

1. **Executive Summary:** Overall feature readiness and major findings.
2. **Coverage Summary:** Number of passed, failed, blocked, and unexecuted tests.
3. **Module-Wise Results:** Parent management, invoice/PDF, routing, bulk sending, failures, security, import, and regression.
4. **Bug Reports:** Exact reproduction steps, expected vs. actual behavior, severity, and evidence.
5. **Data Integrity Results:** Confirmation that member financial records and PDFs remain independent.
6. **WhatsApp Delivery Results:** Verified routing, payloads, unique messages, and provider acknowledgements.
7. **Final Regression Results:** Confirmation that existing Collection Module behavior is preserved.
8. **Release Recommendation:** Ready / Not Ready / Conditionally Ready, with stated blockers.

# 18. Release Acceptance Criteria

The feature is considered ready for deployment only when:

- All 82 cases have been assessed and all applicable P0 and P1 cases pass.
- No critical security, data-integrity, financial, or recipient-routing defects remain.
- The four-member Jadeed X end-to-end scenario passes.
- Independent PDF and invoice generation is verified.
- Centralized recipient routing is verified.
- Bulk send, partial failure, retry, and idempotency behaviors are verified.
- Existing single-client workflows pass regression testing.
- All mandatory audit and delivery records are accurate.
- Any blocked or inapplicable tests have documented reasons and approved disposition.

**Final Verification Goal:**

One Parent Company / Family → Multiple Members → Independent Financial Documents → Correct Centralized WhatsApp Routing → Individual Delivery and Audit Tracking

**No incorrect recipient. No mixed documents. No financial-data corruption. No unintended duplicate messages.**