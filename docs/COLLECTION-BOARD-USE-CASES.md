# Collection Board — use cases, user flows, UI, and data flow

Route: `/collections/board`  
Sidebar: **Collections → Collection Board** (`ListTree`)  
Page: `src/app/(erp)/collections/board/page.tsx`  
Workspace: `src/components/collections/collections-board-workspace.tsx`  
Drag state: `src/components/collections/collections-board-drag.ts`  
Server actions: `listReceivables` and `transitionReceivable` in `src/actions/collections.ts`  
Status catalog: `src/lib/collections/status.ts`

This page is a Kanban of the company’s collection receivables. Each card is one `Receivable`. Dragging a card into another column asks the server to change that receivable’s status. The same rows appear on **Pending Cash List**, **Overview**, and **WhatsApp Billing**. The board does not keep a second copy.

The page has no tab bar. Its sections are the status columns, the search field, and three overlays that open only when a drop needs more information: **Generate invoice**, **Mark as paid**, and **Reason required**.

The whole Collections module, including this page, is English-only. The workspace uses `erp-english-only-pane` with `dir="ltr"` and `lang="en"`. Copy stays English and left-to-right when the rest of the ERP is Roman Urdu or اردو. `/collections` is also in the document-LTR list, so the shell stays LTR on this route.

Setup of the receivables module is in [COLLECTIONS-USAGE.md](./COLLECTIONS-USAGE.md). This document is the product flow of the board: who can open it, what each column means, what a drag does, and where the data is written.

---

## 1. What the page is for

A collections user opens Collection Board to:

1. See every open and closed receivable grouped by status, with a count and an outstanding total on each column.
2. Find a party or a reference without leaving the board.
3. Move a receivable forward by dragging its card: invoice it, mark it sent, put it under process, or confirm it paid.
4. Move it backward, or into **Disputed** / **Written Off**, when their role and a reason allow it.

The board does not create receivables, edit party details, send email or WhatsApp, void invoices, or open a card into a detail page. Those actions live on the sibling Collections screens listed in [§12](#12-where-the-same-receivable-is-used).

A typical card on the board shows:

- Party name (for example `Vision Trading Co (Pvt) Ltd`)
- Reference (for example `RCV-2026-000522`)
- Phone and email on one line, joined with ` · `, when either is stored
- Outstanding amount in PKR (`Rs 4,500`)
- A due chip: `Due 27 Sep 2026`, and a second line `{n}d overdue` when the receivable is overdue

---

## 2. Who can open it

The page loads only for a signed-in company session.

| Check | Key | What it gates |
| --- | --- | --- |
| Route view | `collections.board.view` | Opening `/collections/board`. Missing key redirects away (`assertViewPermissionOrRedirect`) |
| List and move | `collections.receivables.view` | `listReceivables` and every `transitionReceivable`. The board cannot load or move a card without it |
| Generate invoice | `collections.invoice.generate` | The **Generate invoice** dialog, and the client shortcut that opens it when a **Pending** card is dropped on **Invoice Ready** |
| Confirm payment | `collections.payment.confirm` | Dropping a card on **Paid**, which opens **Mark as paid** |
| Dispute or write off | `collections.writeoff` | Dropping a card on **Disputed** or **Written Off** |

`collections.invoice.send` is not read by this page. Marking a card **Sent** from the board checks for an existing dispatch, or a typed reason. It does not check the send permission.

The page also receives `canSend` and `canWriteoff` from the server. The workspace does not read those two flags. Send stays unused here. Write-off is enforced inside `transitionReceivable`, together with an admin-role check.

Company admin receives every Collections key the superadmin has left on. Staff receive only the keys assigned to them. A superadmin acting inside a company bypasses keys and stays scoped to that tenant. Every query is stamped with the logged-in `tenantId` by the database layer.

### What each role can finish from a drag

**View only** (`collections.board.view` and `collections.receivables.view`, without generate, payment, or write-off)

- Search, scroll, and read every column.
- Drag still starts. The server refuses the moves that need another key.
- **Pending → Invoice Ready** shows the toast `Generate an invoice before moving to Invoice Ready.` and does not open the dialog.
- **→ Paid** shows `Payment confirmation required.`
- **→ Disputed** or **→ Written Off** is rejected for lack of `collections.writeoff`.

**Generate, no payment confirm**

- **Pending → Invoice Ready** opens **Generate invoice**.
- **→ Paid** is refused with the payment toast.

**Payment confirm, no generate**

- **→ Paid** opens **Mark as paid**.
- **Pending → Invoice Ready** is refused with the generate toast.

**Staff, even with `collections.writeoff`**

- Forward moves that the keys allow still work (Invoice Ready when they can generate, Paid when they can confirm payment, Sent when a dispatch exists or they type a reason).
- Any move the server classifies as backward, and any drop on **Disputed** or **Written Off**, is rejected with `Only an admin can …`. Staff cannot supply a reason to override that.
- `requireReasonOnBackwardMove` never gets a chance to run for staff, because the admin check throws first.

**Company admin** (default)

- Full board, including backward moves, dispute, and write-off, subject to the reason rules in [§7](#7-what-a-drop-does).

---

## 3. Screen map

```mermaid
flowchart LR
  nav["Collections sidebar"] --> page["/collections/board"]
  page --> search["Search party or reference"]
  page --> cols["Seven status columns"]
  cols --> card["Receivable card"]
  card --> drag["Pointer drag"]
  drag --> gen["Generate invoice dialog"]
  drag --> pay["Mark as paid dialog"]
  drag --> why["Reason required overlay"]
  gen --> inv["CollectionInvoice + status invoiced"]
  pay --> pmt["ReceivablePayment + paid or in_process"]
  why --> hist["Receivable status + history"]
  drag --> hist
```

There is no page title block under the ERP header. The workspace is the search field, then a horizontal row of columns that stretch to the bottom of the main pane.

### Shell around the board

| Chrome | What the user sees |
| --- | --- |
| Sidebar | **Collection Board** is the active child under **Collections**. Icon is `ListTree`. |
| Header back | Goes to `/collections` (Overview). |
| Header breadcrumb | Currently `{Company} / Overview`. `getErpBreadcrumbSegments` returns the first nav item whose href matches the path. `/collections` matches `/collections/board`, and **Overview** is listed before **Collection Board**, so the crumb says Overview while the sidebar highlight is Collection Board. |
| Main pane | `#main-content` switches to a column flex with overflow hidden while `.collections-board` is mounted, so the columns fill the remaining height and the page itself does not scroll. |
| Import popup | The bulk-import progress popup stays hidden while the path starts with `/collections/board`. |

### Layout

- Search input, `max-w-md`, placeholder `Search party or reference…`.
- Column row: `gap-3`, horizontal scroll, vertical overflow hidden. Each column is `260px` wide, white card, `18px` radius, subtle border.
- Column bodies scroll on their own. Those scrollbars are hidden (`.scrollbar-hide`).
- The row’s horizontal scrollbar is the thin rounded forest bar (`.collections-board-scroll`), 8px tall.
- A vertical mouse wheel over the row scrolls the row sideways. If the pointer is over a column body that itself can scroll, and the wheel is mostly vertical, that column scrolls instead and the row stays put.
- While a card is dragged near the left or right edge of the row, the row auto-scrolls sideways (`threshold.x` 0.12, `acceleration` 14). Vertical auto-scroll is off.

On a phone the same layout is used: 260px columns in a sideways scroller. There is no stacked mobile card list on this route.

---

## 4. How the board loads

```mermaid
sequenceDiagram
  participant Browser
  participant Page as board/page.tsx
  participant List as listReceivables
  participant DB as Tenant database

  Browser->>Page: GET /collections/board
  Page->>Page: require session, require collections.board.view
  Page->>List: listReceivables() with no filter
  List->>List: require collections.receivables.view
  List->>DB: Receivable, newest createdAt first
  List->>DB: CollectionInvoice, invoice lines, dispatch log, user names
  List-->>Page: rows with outstanding, overdue, invoices, last dispatch
  Page-->>Browser: CollectionsBoardWorkspace initialRows
```

`listReceivables()` is called with an empty filter, so the board receives every receivable in the tenant whose `deletedAt` is empty. Soft-deleted rows never appear.

Each row is enriched before it reaches the client:

| Field on the card’s data | Source |
| --- | --- |
| `outstanding` | `amountTotal − amountPaid`, never below 0 |
| `overdue` | Due date is before the end of today, and status is neither `paid` nor `written_off`. Overdue is a flag, never its own column |
| `invoices` / `invoiceCount` | Non-void collection invoices still visible for that receivable (a merged invoice is hidden in favour of the statement it was merged into) |
| `lastDispatch` | Latest `CollectionDispatchLog` for that receivable |
| `assignedToName` | App user name for `assignedTo` |

The board renders party, reference, phone, email, outstanding, due date, and overdue. It does not render description, tax id, invoice count, assignee, or last dispatch, even though those fields are on the row.

Cards inside a column keep the server order: newest `createdAt` first. `boardPosition` is stored on the receivable and the transition API can write it, but this page never sends a position and never sorts by it. Dropping a card does not reorder cards inside a column.

After a successful generate, payment, or move, the client calls `listReceivables()` again and replaces the in-memory list. The search text is left as the user typed it.

---

## 5. Search

Search is entirely in the browser. It does not call the server and it does not change the URL.

The query is trimmed and lowercased. A card stays visible when `partyName` or `referenceNo` contains that string. Phone, email, description, and tags are not part of the match.

Column counts and the PKR total under each header are computed from the cards still visible. Clearing the field shows the full list again. An empty match leaves every column up, each with `(0)`, `Rs 0`, and the dashed **Drop here** placeholder.

---

## 6. Columns

`BOARD_COLUMNS` is the full `RECEIVABLE_STATUSES` list, in this order. All seven render, including **Disputed** and **Written Off**. The first screenful is usually **Pending**, **Invoice Ready**, **Sent**, and **Under Process**. **Paid**, **Disputed**, and **Written Off** sit further right on the same row.

`boardColumn: false` on the last two statuses is unused by this page. The workspace does not filter on that flag.

| Order | Key | Label | Header color | Meaning |
| --- | --- | --- | --- | --- |
| 1 | `pending` | Pending | `#F5A524` amber | Owed, no collection invoice yet |
| 2 | `invoiced` | Invoice Ready | `#3B82F6` blue | A collection PDF exists and has not been sent |
| 3 | `sent` | Sent | `#7C6CF0` violet | Delivered by WhatsApp or email, or marked sent by hand, and still awaiting a response |
| 4 | `in_process` | Under Process | `#FB923C` orange | Acknowledged, partly paid, or payment in progress |
| 5 | `paid` | Paid | `#22C55E` green | Payment confirmed in full |
| 6 | `disputed` | Disputed | `#8B8FA3` grey | The party disputes the amount |
| 7 | `written_off` | Written Off | `#64748B` slate | Closed as uncollectable |

### Column header

- A 8px dot and the label, both in the status color.
- The visible card count in parentheses, same color, tabular figures. Example: `(514)`.
- Under that, indented, the sum of `outstanding` for the visible cards in that column, via `pkr()` (`Rs 117,761,000`). The sum is outstanding, not the original invoice total, so a partly paid card adds only what is still owed. Zero-decimal PKR formatting is used (`en-PK`, currency PKR, no fraction digits).

### Empty column

A dashed rounded panel, minimum height 144px, with a `Plus` icon and the text **Drop here**. The column remains a drop target. The plus icon does not create a receivable.

### Card

White card, 16px radius, subtle border, small shadow.

| Line | Rule |
| --- | --- |
| Party | `text-sm` semibold, single line, truncated |
| Reference | `text-xs` muted, truncated |
| Contact | Phone and email joined with ` · `. The line is omitted when both are blank. Truncated |
| Amount | Outstanding, left, medium weight |
| Due chip | Right. Neutral field background: `Due {D Mon YYYY}` from the ISO date (`27 Sep 2026`). When `overdue` is true, the chip uses the danger tint and adds `{days}d overdue` on a second line |

`daysOverdue` counts whole days from the start of the due date to now, and never goes below 0. A due date of 27 Sep on 25 Oct reads `28d overdue`. Paid and written-off cards are never flagged overdue, so their chip stays neutral even when the date is in the past.

Cards are pointer drag handles. They are not links, buttons, or menus. There is no click-through to Pending Cash List.

---

## 7. What a drop does

Drag uses `@dnd-kit` with a pointer sensor. The drag starts after the pointer moves 4 pixels, so a small click does not pick the card up. Touch uses the same pointer sensor (`touch-action: none` on the handle). There is no keyboard sensor, so keyboard-only users cannot move a card.

### While the card is in the air

```mermaid
stateDiagram-v2
  [*] --> Idle
  Idle --> Dragging: pointer moves 4px on a card
  Dragging --> Dragging: pointer enters a column
  Dragging --> Idle: drop, cancel, or pointer up outside
```

| Visual | When |
| --- | --- |
| Source card becomes a dashed placeholder | `isDragging`. Content fades to 40% opacity. `aria-hidden` on the placeholder |
| Floating copy follows the pointer | `DragOverlay`, 236px wide. Lime-tinted fill, forest ring, lifted and rotated 1.5°. Cursor is grabbing. Reduced-motion users get the ring without the rotate |
| Destination column highlights | Pointer is inside that column. Border, inset top bar, and a 16% tint use that column’s status color. Only one column is highlighted. A late hover after cancel is ignored, so a highlight cannot stick |

Collision prefers the column under the pointer, then rectangle overlap. The droppable id is the status key. Releasing over empty column padding, the header, or another card in that column all target that status.

Releasing outside every column does nothing. Releasing in the card’s current column does nothing. Neither case calls the server or shows a toast. The card animates back over 180ms.

The board does not move the card optimistically. It stays in the source column until `listReceivables()` returns after a successful write.

### Server rules

`transitionReceivable({ id, to, via: "board", reason? })` is the only status write the drag calls directly. Payments go through `bulkMarkPaid`, which calls the same function with a payment payload and `via: "checkbox"`.

The server ignores a request whose `to` is not one of the seven status keys (`Unknown status.`). A missing or soft-deleted receivable returns `Receivable not found.`

Forward order, used only to detect a backward step:

`pending → invoiced → sent → in_process → paid`

A move is backward when both ends are in that list and the destination index is lower, or when the card is already `paid` and the destination is something else in that list. Moves whose source or destination is `disputed` or `written_off` are not classified as backward. They use the dispute / write-off rule when the destination is one of those two, and they use no extra admin gate when the destination is a pipeline status. Example: **Disputed → Pending** is allowed for a staff user who can view receivables, with no reason.

| Destination | Extra rule | If the rule fails |
| --- | --- | --- |
| `invoiced` | At least one `CollectionInvoice` with this `receivableId` and status other than `void` | `{ ok: false, message: "GENERATE_INVOICE_REQUIRED" }` |
| `sent` | A dispatch log in status `sent` or `delivered`, or a non-empty reason on this request | `{ ok: false, message: "SEND_REQUIRED" }` when there is no such log and no reason. `queued` and `failed` do not count |
| `paid` | `collections.payment.confirm`, plus a payment amount greater than 0 | `{ ok: false, message: "CONFIRM_PAYMENT_REQUIRED" }` when the amount is missing. The amount actually stored is capped at the outstanding balance |
| `disputed`, `written_off` | `collections.writeoff`, caller must not be staff, reason required | Missing key throws permission denied. Staff throws `Only an admin can mark a receivable disputed.` or `Only an admin can write off a receivable.` Empty reason returns `A reason is required.` |
| Any backward pipeline move | Caller must not be staff. If `requireReasonOnBackwardMove` is on (the default), a reason is required | Staff throws `Only an admin can move a receivable backwards.` Missing reason returns `A reason is required for backward moves.` |

`requireReasonOnBackwardMove` lives in Collections settings (`collections_settings_v1`, default `true`). The Collections settings screen is not in the sidebar; the flag still applies.

On success the receivable’s `status` and `updatedAt` are saved, a `ReceivableStatusHistory` row is written, and these paths are revalidated: `/collections`, `/collections/receivables`, `/collections/board`, `/collections/payments`, `/collections/invoices`.

History fields: `fromStatus`, `toStatus`, `changedBy`, `changedByName`, `changedAt`, `reason`, `via`.

| How the status changed | `via` |
| --- | --- |
| Drag that calls `transitionReceivable` directly, including a reason submit | `board` |
| **Mark as paid** from this page (`bulkMarkPaid`) | `checkbox` |
| Invoice generation moving `pending` to `invoiced` | `system`, reason `Invoice {invoiceNo} generated` |

### How the client reacts

```mermaid
flowchart TD
  drop["Pointer up on a column"] --> same{"Same status?"}
  same -->|yes| stop["No request"]
  same -->|no| pendingInv{"Pending dropped on Invoice Ready?"}
  pendingInv -->|yes, can generate| gen["Open Generate invoice"]
  pendingInv -->|yes, cannot generate| toastGen["Toast: generate first"]
  pendingInv -->|no| call["transitionReceivable via board"]
  call --> code{"Returned message"}
  code -->|GENERATE_INVOICE_REQUIRED| gen2["Open dialog if can generate, else toast"]
  code -->|SEND_REQUIRED| why["Toast, then Reason required"]
  code -->|CONFIRM_PAYMENT_REQUIRED| pay["Open Mark as paid if allowed, else toast"]
  code -->|ok| done["Success toast, reload rows"]
  code -->|other failure| staff{"Message mentions reason, or role is staff?"}
  staff -->|yes| why
  staff -->|no| err["Error toast"]
```

Thrown errors (permission denied, `Only an admin can …`) reject the action. They do not open **Reason required**. The reason overlay opens only when the action returns `{ ok: false }` and the message contains `reason`, or when the signed-in role is `staff` and the action returned a failure. Staff hits on backward, dispute, and write-off throw before that return, so those drags do not open the overlay.

Success toast text is the server message, for example `Moved to Sent.`

---

## 8. User flows

### 8.1 Read the pipeline

1. User opens **Collections → Collection Board**.
2. Columns load with counts and outstanding totals.
3. User scrolls the row sideways, or uses the wheel, to reach **Paid**, **Disputed**, and **Written Off**.
4. User scrolls inside a tall column. The row does not move.
5. User types a party name or `RCV-…` reference. Unrelated cards disappear. Counts and totals shrink to the match.

### 8.2 Pending → Invoice Ready

This is the path for a card that has never had a collection invoice.

1. User drags a **Pending** card onto **Invoice Ready**.
2. If they lack `collections.invoice.generate`, the card snaps back and the toast says to generate an invoice first.
3. Otherwise **Generate invoice** opens for that one receivable. The server is not called yet.
4. The dialog loads active invoice structures (`listCollectionTemplates`). The company’s default structure is preselected. Until the list returns, the dropdown can sit on `standard`.
5. The description under the dropdown is the selected structure’s description.
6. One receivable is selected, so the consolidated-statement checkbox stays hidden.
7. **Generate** calls `generateCollectionInvoices({ receivableIds: [id], templateId, consolidated: false })`.
8. The server requires `collections.invoice.generate`, refuses a zero outstanding balance (`Nothing outstanding on the selected receivables.`), allocates the next collection invoice number (`COL-0001` style, prefix from settings), and writes:
   - `CollectionInvoice` in status `final`, currency `PKR`, tax 0, total equal to outstanding
   - One `CollectionInvoiceLine` (description, qty 1, rate and amount equal to outstanding)
   - When the receivable is still `pending`, status `invoiced` and a history row with `via: "system"`
9. Success toast, dialog closes, board reloads. The card is in **Invoice Ready**.
10. **Cancel**, or dismissing the dialog, leaves the card in **Pending**.

Structures offered (system ids, plus any active custom template):

| Id | Name | What it is for |
| --- | --- | --- |
| `standard` | Standard Invoice | Itemised invoice, one receivable |
| `payment_request` | Payment Request | Compact pay-now layout |
| `statement` | Consolidated Statement | Many receivables as lines. The board’s single-card drop does not show the consolidate checkbox |
| `reminder` | Reminder / Overdue Notice | Overdue reminder layout |
| `proforma` | Proforma | Work not yet formally billed |
| `claim` | Employee / Individual Claim | Simplified non-company layout |

Custom templates are labeled `{name} (custom)`. Branding (logo, address, phone, email, header, footer) comes from Invoice Templates → Customization and is shared by every structure. The board does not edit branding.

Dropping any other status onto **Invoice Ready** skips the shortcut and calls `transitionReceivable`. If a non-void invoice already has this `receivableId`, the status changes immediately (a backward move still needs an admin and, by default, a reason). If none exists, the same generate dialog opens when the user can generate.

The invoice lookup is `CollectionInvoice.receivableId`. A receivable that only appears as a line on someone else’s statement does not satisfy the check.

### 8.3 Invoice Ready → Sent

Two ways onto **Sent**:

**A dispatch already exists**

1. Someone sent the collection invoice from **Pending Cash List** (email or WhatsApp). That write inserts `CollectionDispatchLog` with status `sent` or `delivered`.
2. User drags the card to **Sent**.
3. Server sees the log, sets status `sent`, writes history with `via: "board"` and an empty reason.
4. Toast `Moved to Sent.` The card reloads into **Sent**.

**No successful dispatch**

1. Drag to **Sent** returns `SEND_REQUIRED`.
2. Toast: `Send the invoice or mark as sent manually with a reason.`
3. **Reason required** opens. See [§9.1](#91-reason-required).
4. A non-empty reason is sent with the same transition. The status becomes `sent`. No dispatch log is created. The reason is stored on the history row.
5. The real send action remains on Pending Cash List. The board never opens the send dialog and never attaches a PDF.

### 8.4 Move to Under Process

A direct drop on **Under Process** calls `transitionReceivable` with `to: "in_process"`.

- From **Sent** (or **Invoice Ready**), this is a forward move. No payment row is created. History records the move. Toast `Moved to Under Process.`
- From **Paid**, this is a backward move: admin only, and a reason when the setting is on.
- A partial payment confirmed from a **Paid** drop also lands here. That path is [§8.5](#85-confirm-payment-paid). The status is chosen by the server from the amount, not from the column the user aimed at.

### 8.5 Confirm payment (Paid)

1. User drops a card on **Paid**.
2. The first call has no payment payload, so the server returns `CONFIRM_PAYMENT_REQUIRED` and writes nothing.
3. With `collections.payment.confirm`, **Mark as paid** opens. Without it, the toast is `Payment confirmation required.` and the card stays put.
4. The dialog is the same component Pending Cash List uses.

Fields, reset every time the dialog opens:

| Field | Initial value | Rule |
| --- | --- | --- |
| Party and reference | From the card | Read-only. One target from the board, so the description is `{reference} — {party}` |
| Amount received | Full outstanding | Must be greater than 0 and not more than outstanding (tolerance 0.005). Numeric input. Error text under the field |
| Where paid | Online payment | Also Bank transfer, Cash, Cheque, Other |
| Payment date | Today (`YYYY-MM-DD`) | ERP date picker, one future year available |
| Reference | Empty | Optional transaction or cheque number |
| Notes | Empty | Optional audit note. Placeholder mentions a company account or a partial instalment |

Helper line: an amount below the outstanding balance records a partial payment and keeps the receivable **Under Process**.

5. **Confirm payment** is disabled until the date is set and the amount is valid. While the request runs, the label is `Saving…` and both buttons disable.
6. Confirm calls `bulkMarkPaid`, which calls `transitionReceivable` with `to: "paid"`, `via: "checkbox"`, and the payment.
7. The server inserts `ReceivablePayment`: amount (capped at outstanding), `paidOn`, method, reference, notes, `confirmedBy`, `confirmedAt`, `approvalStatus: "approved"`.
8. `amountPaid` increases by that amount.
   - New paid total covers `amountTotal` (within 0.005): status `paid`. Message `Payment confirmed — receivable fully paid.`
   - Otherwise: status `in_process`. Message `Partial payment recorded — PKR {amount} received, receivable stays Under Process.`
9. The board’s success toast is the bulk wrapper: `1 of 1 receivable(s) updated.` The dialog closes and the board reloads. A full payment shows in **Paid**. A partial payment shows in **Under Process** with the reduced outstanding.
10. **Cancel** closes the dialog and leaves the status unchanged.

### 8.6 Backward move

Example: **Under Process → Sent**, or **Paid → Invoice Ready**.

1. Staff: the action throws `Only an admin can move a receivable backwards.` The card snaps back. **Reason required** does not open.
2. Admin, and `requireReasonOnBackwardMove` is true (default): the action returns `A reason is required for backward moves.` The reason overlay opens because the message contains `reason`.
3. Admin submits a reason. The status changes, history stores the reason and `via: "board"`. Toast `Moved to {label}.`
4. Admin, and the setting is false: the move is saved with no reason prompt.

Leaving **Paid** back into the pipeline is always treated as backward, even when the destination is **Under Process**.

### 8.7 Disputed and Written Off

1. User drops a card on **Disputed** or **Written Off**.
2. Missing `collections.writeoff`: permission error, no overlay.
3. Staff: `Only an admin can mark a receivable disputed.` or `Only an admin can write off a receivable.` No overlay.
4. Admin with an empty reason: `A reason is required.` The overlay opens.
5. Admin submits a reason. Status becomes `disputed` or `written_off`. Outstanding is left as stored. No payment row is written. Written-off cards stop counting as overdue.
6. Dragging a disputed or written-off card back onto **Pending**, **Invoice Ready**, **Sent**, **Under Process**, or **Paid** is not a “backward” move. **Paid** still requires the payment dialog. The other four update the status directly for anyone who can view receivables.

### 8.8 Mark sent, or any returned failure, with a reason

The overlay also opens for a staff user when a transition returns `{ ok: false }` for a reason other than the three coded cases (generate, send, payment). **Continue** resubmits the same destination with the typed reason. If the server still refuses, the error toast shows that message and the overlay stays open.

---

## 9. Overlays

All three sit above the board. Generate and payment use the shared ERP `Dialog`. The reason prompt is a small fixed overlay (`z-50`, `bg-black/20`) with a card, not the shared dialog.

### 9.1 Reason required

| Control | Behavior |
| --- | --- |
| Title | `Reason required` |
| Field | Single line. Placeholder `Why move or mark sent manually?` |
| Cancel | Closes the overlay. The typed text stays in component state, so the next open can still show it. Status is unchanged |
| Continue | Disabled while the trimmed reason is empty or a transition is in flight. Submits `transitionReceivable` with `via: "board"` and the trimmed reason. On success: toast, close, clear the field, reload. On failure: error toast, overlay stays |

### 9.2 Generate invoice

| Control | Behavior |
| --- | --- |
| Title | `Generate invoice` |
| Description | `One PDF invoice will be generated for this receivable.` The board only ever passes one id, so the multi-select wording and the consolidate checkbox are unused here |
| Invoice structure | `ErpDropdown`, menu width matches the trigger. Active templates only |
| Structure blurb | Selected template description |
| Cancel | Closes. No invoice, no status change |
| Generate | Disabled when no template id is selected or a request is in flight. Label becomes `Generating…`. Failure toast leaves the dialog open |

### 9.3 Mark as paid

Documented in [§8.5](#85-confirm-payment-paid). On a narrow screen the dialog is a full-height rounded sheet (`max-md`). **Confirm payment** uses the forest action button. **Cancel** is the outline button.

---

## 10. Drag state

`reduceBoardDrag` is the only client state for highlighting.

| Event | Result |
| --- | --- |
| `start` | Remember the receivable id. Clear any previous column highlight |
| `over` | While a drag is active, store the column id under the pointer. Ignore the event when no drag is active, and ignore a repeat of the same column |
| `end` or `cancel` | Back to idle (`activeId` and `overId` both null) |

`onDragEnd` clears the highlight before it reads the drop, so the column flash ends as the request starts. A failed request does not put the highlight back.

---

## 11. Data model touched by this page

```mermaid
flowchart LR
  subgraph read [Read on load]
    R["Receivable"]
    CI["CollectionInvoice"]
    CL["CollectionInvoiceLine"]
    D["CollectionDispatchLog"]
    U["AppUser names"]
  end
  subgraph write [Write on a successful drop]
    R2["Receivable.status, amountPaid, updatedAt"]
    H["ReceivableStatusHistory"]
    P["ReceivablePayment"]
    CI2["CollectionInvoice + line"]
  end
  R --> Board
  CI --> Board
  CL --> Board
  D --> Board
  U --> Board
  Board --> R2
  Board --> H
  Board --> P
  Board --> CI2
```

| Table | Role on this page |
| --- | --- |
| `Receivable` | One card. Status is one of the seven keys. `outstanding` is derived, not stored. `deletedAt` hides the card. `boardPosition` is not used for ordering here |
| `CollectionInvoice` | Gate for **Invoice Ready**, and the row created by **Generate invoice**. Number series is separate from FBR sale invoices |
| `CollectionInvoiceLine` | One line per receivable covered by that invoice. Used when deciding which invoices are still visible after a merge |
| `CollectionDispatchLog` | Gate for **Sent**. The board does not insert one |
| `ReceivablePayment` | Inserted only by **Mark as paid**. Always `approved` on this path |
| `ReceivableStatusHistory` | One row per real status change, including invoice generation |
| Collections settings (`AppSetting` key `collections_settings_v1`) | Invoice prefix, default due days for a generated invoice that has no single due date, and `requireReasonOnBackwardMove` |

Receivable fields the card displays come from create/edit on Pending Cash List or from Bulk Import: `partyName`, `referenceNo` (`RCV-2026-000522` style), `contactPhone`, `contactEmail`, `amountTotal`, `amountPaid`, `dueDate`, `status`. Reference prefix and invoice prefix default to `RCV` and `COL`.

Generated invoice due date, for the single-receivable case the board uses: the receivable’s own `dueDate`, or today plus `defaultDueDays` (default 14) when the receivable has none.

---

## 12. Where the same receivable is used

These are separate routes. They read and write the same `Receivable` rows. A move on the board shows up on the next load of each of them, because transitions revalidate those paths.

| Route | Sidebar label | How it relates to the board |
| --- | --- | --- |
| `/collections` | Overview | Totals, ageing, status distribution, and the recent-activity feed. A board move becomes a history line (`{reference} ({party}): {from} → {to}`) |
| `/collections/receivables` | Pending Cash List | Creates and edits the receivable, generates invoices for many rows, sends email or WhatsApp (which unlocks a no-reason drop onto **Sent**), confirms payment, and disputes or writes off from the row menu. Same `GenerateInvoiceDialog`, `ConfirmPaymentDialog`, and `transitionReceivable` |
| `/collections/whatsapp` | WhatsApp Billing | Reminds open receivables. Documented in [WHATSAPP-BILLING-USE-CASES.md](./WHATSAPP-BILLING-USE-CASES.md). A successful billing send is a WhatsApp billing message; it is not, by itself, the `CollectionDispatchLog` row the board’s **Sent** gate reads |
| `/collections/import` | Bulk Import | Creates many receivables (source `csv`). They appear on the board as **Pending** after the next load |
| `/collections/templates` | Invoice Templates | The six structures, plus Customization branding, that **Generate invoice** lists |
| `/collections/invoices` | Removed from the sidebar | Invoice list and dispatch log. Redirects to `/collections` for every role. Generation from the board still writes invoices this list would show |
| `/collections/payments` | Removed from the sidebar | Payment log of `ReceivablePayment`. A board confirmation is a row here. Redirects to `/collections` |
| `/collections/settings` | Removed from the sidebar | Where `requireReasonOnBackwardMove` and the number prefixes are stored. Redirects to `/collections` |

Pending Cash List is where a receivable is born. Required fields there are party name, WhatsApp phone, amount (PKR), invoice date, due date, and service provided. CNIC or NTN is optional. New rows start as `pending` with `amountPaid` 0 and a history reason `Created`. The board then shows them in **Pending**.

---

## 13. Worked example

The screenshot at `/collections/board` is this flow, mid-pipeline.

1. **Pending** holds 514 receivables, outstanding `Rs 117,761,000`. `Vision Trading Co (Pvt) Ltd` / `RCV-2026-000522` is overdue (`Due 27 Sep 2026`, `28d overdue`) for `Rs 4,500`. No collection invoice yet, so a drag to **Invoice Ready** opens **Generate invoice** rather than moving the card.
2. **Invoice Ready** holds 4, `Rs 1,274,500`. `Tariq Builders (Pvt) Ltd` already has a non-void collection invoice, so a drag to **Sent** either moves immediately (a `sent` or `delivered` dispatch exists) or asks for a manual-sent reason.
3. **Sent** holds 3, `Rs 380,000`. `Al-Noor Electronics (Pvt) Ltd` at `Rs 250,000` can be dragged to **Under Process** with no payment row, or to **Paid** to open **Mark as paid**.
4. **Under Process** holds 3, `Rs 730,000`, including amounts already partly collected. The header total is what is still outstanding.
5. **Paid**, **Disputed**, and **Written Off** are on the same row, past the horizontal fold.

---

## 14. File map

| Piece | File |
| --- | --- |
| Route, permission gate, initial list | `src/app/(erp)/collections/board/page.tsx` |
| Search, columns, cards, drag, overlays | `src/components/collections/collections-board-workspace.tsx` |
| Highlight reducer | `src/components/collections/collections-board-drag.ts` |
| Generate invoice dialog | `src/components/collections/generate-invoice-dialog.tsx` |
| Mark as paid dialog | `src/components/collections/confirm-payment-dialog.tsx` |
| List, transition, bulk pay | `src/actions/collections.ts` |
| Invoice create and template list | `src/actions/collections-invoices.ts` |
| Status labels, colors, overdue, backward detection | `src/lib/collections/status.ts` |
| Reason-on-backward setting | `src/lib/collections/settings.ts` |
| Column scrollbar and drag chrome | `src/app/globals.css` (`.collections-board-scroll`, `.collections-board-column--drop`, `.collections-board-card--grabbed`) |
| Sidebar entry | `src/lib/nav.ts`, icon in `src/lib/erp-nav-groups.ts` |
| Permission keys | `src/lib/permissions/catalog.ts` |
