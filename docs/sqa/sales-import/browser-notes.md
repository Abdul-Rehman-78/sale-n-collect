# Browser notes — sales import SQA

Signed-in session already on localhost:3000 as Abdullah (Admin). Desktop viewport.

- `/sales/import`: Sale Invoice radio checked on load. Sale Order, Delivery Challan, and Quotation are selectable. Extract stays disabled with no file. Sales sidebar lists Import document above Quotation.
- `/purchases/import`: Purchase Invoice checked on load. Purchase Order and Goods Receipt (GRN) are the other cards. Help text reads “max 6 MB”. Page text does not contain “2 MB”. Purchases sidebar lists Import document above Purchase Order. Extract disabled with no file. Recent imports list shows search, status, and Open draft / Continue review / Retry extraction.
- `/upload-invoice`: Page not found. Not in the sidebar.
- `/sales/import/913e73a0-9852-4cb1-b928-b32ea6947782` (a purchase import id): Page not found.
- Purchase review `/purchases/import/913e73a0-9852-4cb1-b928-b32ea6947782`: Review step current. Duplicate-file warning offers Link to PI-0007 or Create a separate draft. Create draft disabled while vendor is missing. Add line added a third row without an error and left the first two lines unchanged. No Copy line or Paste line control. The extra row was not saved; the page was reloaded before Save progress.
