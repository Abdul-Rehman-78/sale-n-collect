# FBR Digital Invoicing — ERP Integration Approval, Compliance & Technical Readiness Report

> **Document type:** Research & implementation report  
> **Prepared for:** ERP / Invoicing Software Development Team  
> **Research date:** 10 September 2026  
> **Status:** Current guidance based on official FBR / PRAL publications  
> **Source:** Converted from the supplied report, including text, tables, callouts, and image-based diagrams.

---

## Core Conclusion

FBR approval is not primarily a visual review of the ERP interface. The effective acceptance gate is:

- correct onboarding;
- infrastructure registration;
- tax-rule compliance;
- successful completion of the taxpayer’s applicable FBR sandbox scenarios; and
- transition to production activation.

> **Important:** This report is technical/compliance guidance, not legal or tax advice. FBR notifications, Sales Tax Rules, current API documentation and written directions from FBR/PRAL prevail over this report.

---

# Executive Summary

For an ERP or invoicing application, there are two distinct FBR-related approval paths:

1. **Normal taxpayer integration path**  
   A registered person’s ERP is integrated through PRAL or another FBR Licensed Integrator.

2. **Licensed Integrator path**  
   A software company applies separately to become an FBR Licensed Integrator itself.

| Track | What FBR evaluates | Practical meaning |
|---|---|---|
| Normal ERP integration | Taxpayer chooses PRAL / Licensed Integrator, registers system details and infrastructure, receives sandbox access, passes applicable scenarios and transitions to production. | Most ERP vendors should start here. |
| Licensed Integrator licence | Company-level eligibility assessment by FBR Licensing Committee, including corporate documents, technical capacity, financial history and possible physical inspection. | Needed only if your company wants to provide official integration services as an FBR licensee. |

### What FBR effectively evaluates in the ERP

- Correct taxpayer/ERP registration
- Secure API connectivity
- Valid invoice schema
- Tax classification and calculations
- Successful sandbox scenarios
- Storage of FBR responses and invoice numbers
- QR/invoice output
- Controlled corrections
- Offline/retry behavior
- Audit logs
- Long-term record retention

### Recommended engineering approach

Build a **dedicated FBR fiscalization layer** instead of embedding FBR logic directly into general invoice screens. This isolates regulatory change, simplifies testing and provides stronger audit traceability.

---

# 1. Scope and Regulatory Basis

The report is based on the current FBR Digital Invoicing framework, including the amended Sales Tax Rules, phased integration notification, PRAL Digital Invoicing User Manual, current public API technical specification and subsequent operational directions.

| Instrument | Relevance | Ref. |
|---|---|---|
| S.R.O. 69(I)/2025 | Replaced Chapter XIV of the Sales Tax Rules, 2006 and sets obligations for integrated persons, software functions, records, offline operation and Licensed Integrators. | [R1] |
| S.R.O. 1413(I)/2025 | Superseded S.R.O. 709(I)/2025 and established phased dates for registration, testing and electronic invoice issuance across categories of sales-tax-registered persons. | [R2] |
| STGO 01 of 2026 | Clarifies integration arrangements and permits cancellation/deletion/editing of a valid digital invoice for bona fide mistake within 72 hours; later changes require prior Commissioner approval. | [R3] |
| DI API Technical Specification v1.12 | Defines API payloads, reference APIs, validation behavior and sandbox scenarios. | [R4] |
| DI User Manual v1.4 | Describes taxpayer and Licensed Integrator onboarding, ERP details, IP approval, sandbox and production transition. | [R5] |

### Current-status note

FBR’s FAQ still contains some older references to S.R.O. 709(I)/2025, while S.R.O. 1413(I)/2025 expressly superseded that notification. For implementation dates and current legal effect, use the latest notification/order rather than relying only on FAQ wording.

---

# 2. The Two Approval / Compliance Tracks

## 2.1 Track A — ERP used by a taxpayer

FBR’s rules require notified registered persons to integrate electronic invoicing/POS software with FBR through a Licensed Integrator. PRAL is expressly permitted to act as a Licensed Integrator and provide integration services to registered persons without charge. [R1][R6]

Typical flow:

- The taxpayer selects PRAL or another FBR Licensed Integrator.
- ERP/system details, business nature, sector and infrastructure information are registered.
- Sandbox credentials are issued and applicable business scenarios are tested.
- Successful testing leads to production onboarding and real-time digital invoicing.

## 2.2 Track B — Your company becomes a Licensed Integrator

This is a separate company-level licence. It is relevant only if the software company wants the legal right to integrate notified registered persons with FBR as a Licensed Integrator.

The licensing rules include corporate, technical, financial and operational criteria. [R1]

---

# 3. Taxpayer ERP Onboarding and Approval Journey

The flow diagram on page 5 is translated below into Markdown/Mermaid.

```mermaid
flowchart LR
    A[Taxpayer selects<br/>PRAL / Licensed Integrator]
    B[Register ERP<br/>Provider, version, sector]
    C[Register Infrastructure<br/>Hosting + IP whitelisting]
    D[Sandbox<br/>Token + assigned scenarios]
    E[Validation<br/>Pass applicable test invoicing]
    F[Production<br/>Token + real-time invoicing]

    A --> B --> C --> D --> E --> F
```

### ERP onboarding stages

| Stage | FBR / PRAL activity | ERP engineering requirement |
|---|---|---|
| 1. Select integrator | Taxpayer selects PRAL or another valid FBR Licensed Integrator. | Confirm the integrator is currently licensed. |
| 2. Register system | Provide ERP/System Provider, deployment type, software version, technical/support details, Business Nature and Sector. | Maintain versioned releases and tenant-specific configuration. |
| 3. Register infrastructure | Provide hosting/server information and IP addresses; PRAL route includes Data Centre IP acceptance/rejection. | Use stable production egress IPs and documented hosting. |
| 4. Sandbox access | Use sandbox security token and test endpoints. | Keep sandbox and production secrets/configuration isolated. |
| 5. Scenario testing | Submit all scenarios assigned to the taxpayer’s business nature and sector. | Automate scenario fixtures and expected validation outcomes. |
| 6. Production | After required scenarios are completed, obtain/use production credentials and begin real-time reporting. | Enable monitoring, reconciliation and incident handling before go-live. |

---

# 4. Functional and Compliance Evaluation Matrix

| Evaluation area | What is checked / required | Recommended ERP control |
|---|---|---|
| ERP registration | Provider, version, cloud/on-prem model, sector/business nature | Versioned application identity; tenant onboarding records |
| Authentication | Valid FBR/PRAL security token | Server-side secret storage; no browser exposure |
| Network | Hosting and allowed IP infrastructure | Stable egress IP, allowlisting, environment segregation |
| Invoice structure | Mandatory header and item fields | Schema validation before API submission |
| Taxpayer identity | Correct seller registration | Tenant identity locked to correct NTN/registration |
| Buyer identity | Buyer identifiers and registration type | Buyer master validation and status lookup |
| Fiscal classification | HS Code, Sale Type, UOM, rate, SRO and sector logic | Dedicated tax classification engine |
| Tax calculation | Sales tax, further/extra tax, FED, withholding, discounts | Central calculation service and rounding controls |
| Sandbox acceptance | Applicable SN001–SN028 scenarios | Automated compliance test suite |
| Fiscalization | FBR invoice number and API response | Persist exact request/response and FBR number |
| Invoice output | Required FBR details and QR | Controlled template / renderer |
| Corrections | Edit/cancel/delete restrictions, credit/debit notes | Locked finalized state and adjustment workflow |
| Audit & storage | Activity/system-event logs; reconstruct original transmission | Append-only fiscal audit history |
| Offline resilience | Identify offline invoices and later upload | Durable retry/offline queue and reconciliation |
| Retention | Electronic invoice records retained for six years | Long-term storage, backups, retrieval and integrity |

---

# 5. Invoice Data and Tax Validation Requirements

The FBR API is not merely a transport endpoint. It applies domain validation across:

- taxpayer identity;
- invoice type;
- sale type;
- product/service classification;
- tax rates; and
- statutory references.

The ERP should therefore model these relationships explicitly. [R4]

| Data group | Implementation coverage |
|---|---|
| Header / party data | Invoice type/date; seller NTN/CNIC, name, province and address; buyer NTN/CNIC, name, province, address and registration type; original invoice reference; sandbox scenario ID. |
| Line / item data | HS Code; product/service description; tax rate; UOM; quantity; values; sales tax; withheld tax; extra tax; further tax; FED; discount; Sale Type; SRO schedule/item where applicable. |
| Reference/master data | Province codes, document types, UOMs, item/HS mappings, transaction/sale types, tax rates, SRO references and taxpayer registration status. |

> ## Critical Design Rule
> Do not model Pakistan tax compliance as a single editable “tax rate” field.  
> FBR validation can depend on the relationship between **HS Code, Sale Type, UOM, tax rate, SRO, taxpayer classification, buyer registration and sector**.  
> Build a **rule-driven classification layer**.

---

# 6. Sandbox Testing — The Practical Acceptance Gate

The public technical specification defines **28 sandbox scenarios**. A taxpayer is assigned scenarios according to business nature and sector.

For a multi-industry ERP product, supporting and regression-testing the full scenario library is the safest product strategy even when one customer needs only a subset. [R4][R5]

| ID | Scenario | ID | Scenario |
|---|---|---|---|
| SN001 | Standard-rate goods — registered buyer | SN002 | Standard-rate goods — unregistered buyer |
| SN003 | Steel melting / re-rolling | SN004 | Ship breaking |
| SN005 | Reduced-rate goods | SN006 | Exempt goods |
| SN007 | Zero-rated goods | SN008 | Third Schedule goods |
| SN009 | Cotton ginner / spinner | SN010 | Telecom |
| SN011 | Steel toll manufacturing | SN012 | Petroleum |
| SN013 | Electricity | SN014 | Gas / CNG supply |
| SN015 | Mobile phones | SN016 | Processing / conversion |
| SN017 | Goods with FED in sales-tax mode | SN018 | Services with FED in sales-tax mode |
| SN019 | Services | SN020 | Electric vehicles |
| SN021 | Cement / concrete block | SN022 | Potassium chlorate |
| SN023 | CNG sales | SN024 | SRO 297(I)/2023 goods |
| SN025 | Specified pharmaceutical supplies | SN026 | Retail consumer — standard rate |
| SN027 | Retail consumer — Third Schedule | SN028 | Retail consumer — reduced rate |

### Internal release recommendation

Treat every supported FBR scenario as an automated regression test with:

- known request fixture;
- expected local validation;
- expected FBR sandbox result; and
- mapping to the exact ERP transaction type.

---

# 7. Security, Infrastructure and Reliability

FBR/PRAL documentation requires secure transmission and identifies authentication and infrastructure controls. The PRAL onboarding flow requests hosting information and server IPs, while API access uses a security token. [R4][R5]

| Control | Recommended implementation |
|---|---|
| Credential handling | Store FBR tokens only in backend secret management. Never expose them in browser/mobile client code. |
| Environment separation | Separate sandbox and production endpoints, tokens, logs and configuration. |
| Network controls | Use stable egress IP(s), controlled firewall rules and documented infrastructure changes. |
| Tenant isolation | Ensure one customer can never submit using another customer’s FBR identity/token. |
| Idempotency | Prevent duplicate fiscal invoices when retries occur after timeouts or uncertain responses. |
| Observability | Log submission latency, validation failures, queue age, token errors, FBR downtime and reconciliation gaps. |
| Backups & recovery | Back up immutable fiscal records and test restoration/reconstruction of historical invoices. |

### Security certification distinction

The reviewed core FBR Digital Invoicing material does **not** state that every taxpayer ERP must first hold ISO 27001 or SOC 2 certification.

Nevertheless, secure transmission, secure preservation, auditability and reliable operation are direct obligations. A commercial SaaS ERP should implement strong security governance independently of whether a named certification is required.

---

# 8. Invoice Output, Records and Auditability

S.R.O. 69(I)/2025 requires the electronic invoicing system to:

- generate/receive/store invoice data;
- issue prescribed invoices;
- transmit securely;
- receive the FBR invoice number;
- preserve reported data securely;
- generate a QR code; and
- record adjustments, modifications, cancellations and system events.

Electronic invoice and debit/credit-note records are retained for **six years**. [R1]

### ERP implementation expectations

- Persist the exact original invoice payload and the exact FBR request/response used for fiscalization.
- Persist the unique FBR invoice number as a first-class immutable identifier.
- Maintain user/action timestamps for create, validate, submit, retry, cancel, credit/debit adjustment and print/reprint events.
- Make historical records reproducible in the form originally transmitted for technical/tax audit purposes.
- Keep fiscal audit history append-only; business-friendly “edits” should generate controlled events rather than silently overwrite history.

### QR-size documentation inconsistency

S.R.O. 69(I)/2025 states a **7 × 7 mm** QR dimension, while the public API technical specification describes a **1 × 1 inch** print dimension.

Do not bury this value in code. Keep physical QR sizing configurable and obtain current written clarification from FBR/PRAL before production sign-off.

---

# 9. Corrections, Cancellations and Adjustment Workflows

STGO 01 of 2026 permits cancellation, deletion or editing of a valid electronic sales tax invoice generated due to a bona fide mistake through FBR’s computerized system **within 72 hours**.

After 72 hours, prior approval of the concerned Commissioner Inland Revenue is required. [R3]

| State | User behavior | Compliance principle |
|---|---|---|
| Draft | Freely editable inside ERP | No FBR fiscal record yet |
| Locally Validated | Edit allowed; re-validation required after change | Ready for FBR validation/submission |
| Submitted / Pending | Restrict edits while response state is uncertain | Avoid duplicate/contradictory submissions |
| FBR Valid / Fiscalized | Lock ordinary editing | Use governed correction/cancellation/debit-credit workflows |
| Corrected / Adjusted | Preserve linkage to original transaction | Keep complete chain of references and audit events |

---

# 10. Offline Operation and Failure Handling

Under the Sales Tax Rules, invoices generated during software, internet or power failure are to be identified as **offline-mode invoices** and uploaded within **24 hours of restoration**.

Operational failure, disruption, damage or tampering also carries reporting obligations. [R1]

### Recommended failure workflow

1. Create invoice with a unique internal identifier and immutable local timestamp.
2. Perform local schema/tax validation before attempting external submission.
3. Submit to FBR through a durable queue rather than only a synchronous UI request.
4. On timeout, mark status as **unknown/pending reconciliation** rather than immediately creating another invoice.
5. Retry safely using idempotency/deduplication logic and persist every attempt.
6. Reconcile pending/offline records against FBR results and surface unresolved exceptions to operations.

---

# 11. Technical Audit Readiness

FBR may require records and conduct technical audit activity. The ERP should allow an auditor or authorized internal operator to trace one business invoice from creation through FBR fiscalization and accounting without manual reconstruction. [R1]

The flow shown in the report is represented below:

```mermaid
flowchart LR
    A[ERP Invoice]
    B[Tax Classification]
    C[Exact JSON]
    D[FBR Response]
    E[FBR Invoice No.]
    F[Printed Invoice]
    G[Accounting Entry]

    A --> B --> C --> D --> E --> F --> G
```

---

# 12. Becoming an FBR Licensed Integrator

A software company that wants to act as the official Licensed Integrator for registered persons must apply under the licensing rules.

This is different from simply building an ERP that uses PRAL or another Licensed Integrator. [R1]

| Requirement area | Published criterion / evidence |
|---|---|
| Company profile | Comprehensive corporate profile and incorporation records |
| People | Managerial/technical personnel, qualifications, experience and employee count |
| Technical capacity | Evidence of ERP and payment-processing development/integration capability |
| Professional registration | P@SHA or ICAP registration certificate as specified in the rule |
| Financial history | Audited accounts for the last three financial years |
| Capital | Paid-up capital for latest financial year of at least PKR 10 million |
| Tax/corporate documents | NTN, Sales Tax registration if required, directors’ CNICs |
| Track record | Major clientele and projects executed during the last three years |
| Integrity undertaking | No government/provincial blacklisting and no confirmed fiscal-fraud involvement |
| Evaluation process | Document scrutiny/eligibility evaluation; possible physical inspection; recommendation or rejection with reasons |

### Published licensing timelines

S.R.O. 69(I)/2025 states that the Licensing Committee:

- evaluates eligibility within **seven days** of receipt;
- may conduct physical inspection;
- should recommend or reject an application within **fifteen days** of submission;
- grants the licence after Board approval to a recommended applicant;
- issues a licence valid for **five years**; and
- treats the licence as **non-transferable**. [R1]

---

# 13. Most Likely Reasons an ERP Fails FBR Testing

| Failure class | Typical problem |
|---|---|
| Identity mismatch | Seller/buyer NTN/CNIC or registration classification does not match the submitting taxpayer/transaction. |
| Tax-rule mismatch | Selected Sale Type, rate, HS Code, UOM or SRO combination is invalid. |
| Calculation error | Tax values, further/extra tax, FED, withholding or totals do not reconcile. |
| Sector restriction | A transaction/scenario is submitted by a taxpayer not eligible for that sector/business rule. |
| Adjustment error | Incorrect original invoice reference, invoice type or debit/credit-note treatment. |
| Credential/environment error | Wrong token, wrong seller/token association, wrong endpoint or IP/network issue. |
| Duplicate/retry issue | Timeout handling creates duplicate fiscalization attempts or uncertain state. |
| Incomplete audit trail | ERP cannot reproduce what was originally submitted or why a correction occurred. |

---

# 14. Recommended FBR-Ready System Architecture

The architecture diagram on page 12 is translated below.

```mermaid
flowchart TB
    A["ERP / Invoicing UI<br/>Invoice creation, buyer/seller master data, product/service setup"]
    B["Pakistan Tax & Classification Engine<br/>HS Code • Sale Type • UOM • tax rate • SRO • FED • further/extra tax"]
    C["FBR Fiscalization Service<br/>Reference APIs • local validation • validate/post • idempotency • error translator"]
    D["Reliability & Security Layer<br/>Secret vault • fixed egress IP • retry queue • offline mode • environment separation"]
    E["Immutable Fiscal Record<br/>Original payload • FBR request/response • invoice number • timestamps • audit events"]
    F["Invoice Output & Accounting<br/>QR/FBR details • PDF/print • credit/debit note workflow • ledger posting"]

    A --> B --> C --> D --> E --> F
```

### Architectural interpretation

The report recommends separating the ERP into six logical layers:

1. **ERP / Invoicing UI**
2. **Pakistan Tax & Classification Engine**
3. **FBR Fiscalization Service**
4. **Reliability & Security Layer**
5. **Immutable Fiscal Record**
6. **Invoice Output & Accounting**

This separation keeps tax rules, API behavior, reliability controls and immutable compliance records isolated from general ERP UI logic.

---

# 15. Product “Definition of Done” — FBR Readiness Checklist

| Readiness area | Acceptance criterion |
|---|---|
| Tax model | Products/services support HS Code, UOM, Sale Type, rates, SRO mapping and relevant tax components. |
| Taxpayer configuration | Each tenant has validated registration details, province, business nature, sector and FBR integration configuration. |
| Buyer validation | Registered/unregistered status and identifiers can be validated and stored. |
| Reference data | FBR master/reference data is synchronized or queried and changes are handled safely. |
| Fiscal workflow | Draft → validate → submit → fiscalize → controlled correction states are implemented. |
| Duplicate protection | Retries cannot create accidental duplicate fiscal invoices. |
| Scenario suite | Applicable FBR sandbox scenarios have automated fixtures and regression tests. |
| Audit trail | Every submission, retry, response and correction is permanently traceable. |
| Offline/retry | Durable queue, outage handling and reconciliation are production-ready. |
| Security | Tokens are backend-only; environments and tenants are isolated; access is least-privilege. |
| Retention | Fiscal records and debit/credit notes can be retained and restored for at least six years. |
| Invoice rendering | Required FBR details and QR are printed/generated correctly and configuration is version-controlled. |
| Monitoring | Alerts exist for submission failures, queue backlog, token/network errors and unresolved reconciliation. |
| Change management | FBR rule/API changes can be released independently through the fiscal/tax layer. |

---

# 16. Recommended Implementation Plan

| Phase | Workstream | Exit criterion |
|---|---|---|
| Phase 1 — Compliance model | Define invoice state machine, tenant/taxpayer configuration, FBR master data, HS/Sale Type/UOM/SRO relationships and audit model. | Foundation complete before API wiring. |
| Phase 2 — FBR connector | Implement reference APIs, validation, submission, token management, environment separation and structured response/error model. | Can submit controlled sandbox invoices. |
| Phase 3 — Scenario QA | Implement SN001–SN028 fixtures, test data factory and automated regression pack; map each supported ERP transaction type to FBR scenario logic. | Repeatable sandbox acceptance testing. |
| Phase 4 — Reliability | Add queues, retry/idempotency, offline handling, monitoring, reconciliation and incident runbooks. | Production-grade behavior during failure. |
| Phase 5 — Fiscal UX | Lock fiscalized records, add correction/debit-credit workflows, QR/invoice renderer, audit viewer and compliance exports. | Operationally safe for finance users. |
| Phase 6 — Customer onboarding | Integrate first taxpayer through PRAL/Licensed Integrator, register infrastructure, complete assigned scenarios and obtain production credentials. | First live FBR customer. |
| Phase 7 — Optional LI strategy | Only after business justification: prepare eligibility documents, audited history, capital and technical evidence for Licensed Integrator application. | Separate commercial/licensing initiative. |

> ## Recommended Immediate Next Step
> Before coding more UI, freeze a developer-level FBR compliance specification covering:
>
> - database schema;
> - invoice states;
> - API contracts;
> - all FBR fields;
> - reference-data strategy;
> - SN001–SN028 test matrix;
> - error mapping;
> - idempotency rules;
> - offline/retry behavior;
> - correction workflows; and
> - audit-log requirements.

---

# 17. Official Sources and Reference Documents

- **[R1]** FBR — S.R.O. 69(I)/2025, amendments to Sales Tax Rules 2006 / Chapter XIV
- **[R2]** FBR — S.R.O. 1413(I)/2025, registered persons required to integrate / phased rollout
- **[R3]** FBR — Sales Tax General Order No. 01 of 2026 / IR Operations
- **[R4]** PRAL / FBR — Digital Invoicing API Technical Specification, Version 1.12
- **[R5]** PRAL / FBR — Digital Invoicing User Manual, Version 1.4
- **[R6]** FBR — Digital Invoicing FAQs
- **[R7]** FBR — Digital Invoicing Technical Assistance
- **[R8]** FBR — Current List of Licensed Integrators
- **[R9]** FBR — Digital Invoicing Legal Provisions
- **[R10]** FBR — Licensing Committee notices

---

# Implementation Takeaways

The supplied report consistently emphasizes the following engineering priorities:

1. Treat FBR readiness as a **compliance and transaction-state problem**, not primarily a UI problem.
2. Build a **tax classification engine** instead of relying on manually entered tax rates.
3. Keep **FBR fiscalization isolated** from ordinary invoice UI/business logic.
4. Store original payloads, API responses, FBR invoice numbers and audit events as **immutable fiscal records**.
5. Use **idempotent queues and reconciliation** for retries, outages and uncertain states.
6. Automate the **SN001–SN028 sandbox scenario suite**.
7. Lock fiscalized invoices and use controlled correction/debit-credit workflows.
8. Keep sandbox and production credentials, endpoints and logs fully separated.
9. Retain fiscal records for at least **six years**.
10. Treat the Licensed Integrator application as a **separate company-level licensing initiative** from normal ERP integration.

---

## Conversion Note

This Markdown version consolidates both the report’s parsed text and the information presented visually in its diagrams, callout boxes and tables. The major image-based diagrams from pages 5, 10 and 12 have been represented as Mermaid flowcharts so the document remains portable and editable as a single `.md` file.
