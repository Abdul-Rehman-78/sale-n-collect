/**
 * Static content for the public landing page (`/`).
 * Copy lives here so sections stay presentational and translations can be
 * layered on later without touching layout code.
 */

export const LANDING_DEMO_HREF = "https://wa.me/923392003691?text=Hi%2C%20I%27d%20like%20a%20JadeedX%20ERP%20demo";
export const LANDING_WHATSAPP_HREF = "https://wa.me/923392003691";
export const LANDING_WHATSAPP_DISPLAY = "+92 339 2003691";
export const LANDING_EMAIL = "support@erp.jadeedx.com";

export const LANDING_ASSETS = {
  logo: "/branding/jadeedx-erp-logo-dark.svg",
  whatsapp: "/branding/whatsapp.svg",
  pdf: "/branding/pdf-icon.png",
  fbr: "/fbr-digital-invoicing.png",
  dashboard: "/marketing/dashboard.jpg",
  invoice: "/marketing/invoice-preview.jpg",
  mobileDashboard: "/marketing/mobile-dashboard.jpg",
  mobileSales: "/marketing/mobile-sales.jpg",
  gmail: "/email-providers/gmail.svg",
  outlook: "/email-providers/outlook.svg",
  godaddy: "/email-providers/godaddy.svg",
  hostinger: "/email-providers/hostinger.svg",
  yahoo: "/email-providers/yahoo-mail.png",
  openai: "/llm/openai-logo.svg",
  gemini: "/llm/gemini-logo.svg",
} as const;

/** DiceBear Notionists avatars (same style as in-app user avatars), stored locally. */
export const AVATARS = {
  ayesha: "/marketing/avatars/ayesha.svg",
  bilal: "/marketing/avatars/bilal.svg",
  sana: "/marketing/avatars/sana.svg",
  hamza: "/marketing/avatars/hamza.svg",
  zainab: "/marketing/avatars/zainab.svg",
  omar: "/marketing/avatars/omar.svg",
} as const;

export const NAV_LINKS = [
  { href: "#flow", label: "Platform" },
  { href: "#fbr", label: "FBR" },
  { href: "#whatsapp", label: "WhatsApp" },
  { href: "#ai", label: "AI" },
  { href: "#email", label: "Email" },
  { href: "#hr", label: "HR & Payroll" },
] as const;

export type FlowIcon = "create" | "validate" | "fiscalize" | "deliver" | "collect" | "report";

/** Demo FBR invoice number shown on sample cards (fictional data). */
export const DEMO_IRN = "4210199DIA1767598304521";

export const FLOW_STEPS: { icon: FlowIcon; title: string; body: string }[] = [
  { icon: "create", title: "Create", body: "Customer, HS code and tax fill in as you type." },
  { icon: "validate", title: "Validate", body: "FBR checks it before anything is filed." },
  { icon: "fiscalize", title: "Fiscalize", body: "IRN and QR land on the PDF automatically." },
  { icon: "deliver", title: "Deliver", body: "Sent by WhatsApp or your own email." },
  { icon: "collect", title: "Collect", body: "Reminders escalate until it is marked paid." },
  { icon: "report", title: "Report", body: "Stock, ledger and Insights update at once." },
];

export const FBR_POINTS = [
  { title: "Validate, then post", body: "in one click" },
  { title: "HS codes & rates", body: "filled for you" },
  { title: "Sandbox sign-off", body: "before you go live" },
  { title: "Full audit trail", body: "on every invoice" },
] as const;

export type WaTabId = "invoice" | "reminder" | "monthly" | "status";

export const WA_TABS: { id: WaTabId; label: string; title: string; body: string; short: string; points: [string, string] }[] = [
  {
    id: "invoice",
    short: "Invoices",
    label: "Invoices on WhatsApp",
    title: "Invoice Sent on Whatsapp",
    body: "Send any sale invoice, order or challan as a WhatsApp document straight from the list or the review screen. The PDF is the same one you print, with the FBR QR included.",
    points: ["Customer, amount and due date filled from the document", "Works for vendors too, including purchase orders and GRNs"],
  },
  {
    id: "reminder",
    short: "Reminders",
    label: "Payment reminders",
    title: "Auto Send Reminders",
    body: "Pick a friendly reminder, a final notice or an overdue notice. Overdue age is counted on Pakistan’s calendar, so “due today” never reads as late.",
    points: ["Merge several unpaid invoices into one statement", "Mark fully or partly paid right from the row"],
  },
  {
    id: "monthly",
    short: "Monthly",
    label: "Monthly billing",
    title: "Run Monthly Billings",
    body: "Move retainers and subscriptions to the Monthly board. See who is paid, part-paid or overdue, then select all and send the month’s bills together.",
    points: ["Days-to-send and overdue counts per customer", "Your branded collection invoice, every time"],
  },
  {
    id: "status",
    short: "Status",
    label: "Delivery status",
    title: "Status Updates",
    body: "Every send is logged with its delivery receipt: sent, delivered, read or failed. Retry a failure in one tap, or see the reason Meta gave.",
    points: ["A later “sent” never overwrites a “read”", "Full history per party and per invoice"],
  },
];

export type DeliveryStatus = "read" | "delivered" | "sent" | "failed";

export const DELIVERY_LOG: { name: string; what: string; status: DeliveryStatus; label: string; avatar: string }[] = [
  { name: "Crescent Retail", what: "Invoice SI-0024", status: "read", label: "Read", avatar: AVATARS.bilal },
  { name: "Unity Stores", what: "Friendly reminder", status: "delivered", label: "Delivered", avatar: AVATARS.zainab },
  { name: "Northline Packaging", what: "Final notice", status: "sent", label: "Sent", avatar: AVATARS.hamza },
  { name: "Raza Traders", what: "Overdue notice", status: "failed", label: "Failed · retry", avatar: AVATARS.omar },
];

export type AiCapIcon = "reply" | "ask" | "import" | "report";

export const AI_CAPS: { icon: AiCapIcon; title: string; body: string }[] = [
  { icon: "reply", title: "Replies drafted from the ledger", body: "English, Roman Urdu or اردو, with the right invoices attached." },
  { icon: "ask", title: "Ask your data", body: "Plain questions, answered in two lines with the figures first." },
  { icon: "import", title: "Supplier bills in, drafts out", body: "Upload a PDF, photo or sheet. Review the lines, get a draft." },
  { icon: "report", title: "Reports that explain themselves", body: "Every report opens with a short summary of what changed." },
];

export const EMAIL_PROVIDERS: { name: string; note: string; logo: string | null; connected: boolean }[] = [
  { name: "Gmail", note: "Google Workspace or personal", logo: LANDING_ASSETS.gmail, connected: true },
  { name: "Outlook", note: "Microsoft 365 and Outlook.com", logo: LANDING_ASSETS.outlook, connected: false },
  { name: "GoDaddy", note: "Professional email on your domain", logo: LANDING_ASSETS.godaddy, connected: false },
  { name: "Hostinger", note: "Business email on your domain", logo: LANDING_ASSETS.hostinger, connected: false },
  { name: "Yahoo Mail", note: "Personal and business email", logo: LANDING_ASSETS.yahoo, connected: false },
  { name: "Any Email server", note: "Custom host, port and login", logo: null, connected: false },
];

export const MODULES = [
  { n: "01", name: "Sales", body: "Quotation → order → delivery challan → invoice, with print formats and CSV line import.", tag: "FBR-ready" },
  { n: "02", name: "Purchases", body: "Purchase orders, goods receipts and invoices. Import supplier bills from PDF or photo.", tag: "AI import" },
  { n: "03", name: "Inventory", body: "Spreadsheet-style bulk entry, stock tracking per item, HS codes suggested as you type.", tag: "200 rows / save" },
  { n: "04", name: "Collections", body: "Pending cash, a board from Invoice Ready to Paid, disputes and monthly billing.", tag: "WhatsApp" },
  { n: "05", name: "Insights", body: "Financial-year dashboards, FBR backlog, supplier share, and an exportable PDF/Excel report.", tag: "AI summary" },
  { n: "06", name: "HR & Payroll", body: "Staff, salary, advances, overtime, loans, payroll runs and final settlement.", tag: "Payroll" },
  { n: "07", name: "Team & roles", body: "Admins and staff with per-module permissions, invitations and seat limits.", tag: "Access control" },
  { n: "08", name: "Three languages", body: "Work in English, Roman Urdu or اردو with right-to-left layout. Numbers stay 0–9.", tag: "EN · UR · اردو" },
] as const;

export const APPROVALS = [
  { name: "Sana Iqbal", what: "Leave · 2 days", avatar: AVATARS.sana },
  { name: "Hamza Ali", what: "Advance · Rs 25,000", avatar: AVATARS.hamza },
  { name: "Zainab Malik", what: "Petty cash · Rs 4,800", avatar: AVATARS.zainab },
] as const;
