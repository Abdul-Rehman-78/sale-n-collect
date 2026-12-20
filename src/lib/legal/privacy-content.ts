import type { LegalDocument } from "@/lib/legal/legal-types";

export const PRIVACY_EN: LegalDocument = {
  title: "Privacy Policy",
  updated: "Last updated: 14 December 2026",
  summary:
    "What Amekit Sales and Collect collects, why, who else handles it, and how to ask for access, correction, or deletion.",
  highlights: [
    { label: "Your records", text: "Your company controls what it enters. Jadeedx hosts it." },
    { label: "Cookies", text: "No analytics or advertising cookies" },
    { label: "Data sales", text: "We do not sell personal data" },
    { label: "Hosting", text: "Asia Pacific (Tokyo)" },
  ],
  sections: [
    {
      title: "Who operates Amekit Sales and Collect",
      blocks: [
        {
          kind: "p",
          text: "**Jadeedx (PVT) Limited** operates **Amekit Sales and Collect**, a cloud business application for Pakistani companies. Jadeedx runs the software, hosts your data, and decides how accounts and security work.",
        },
        {
          kind: "p",
          text: "Each customer company decides what it enters about its own buyers, suppliers, and staff. For those business records, Jadeedx acts as the company's service provider and processes them only to provide the ERP. For account, security, and service-operation data, Jadeedx decides how the data is used.",
        },
        { kind: "p", text: "Contact: {{email}}, {{phone}}." },
        {
          kind: "p",
          text: "Pakistan has not enacted a general personal-data protection law. A Personal Data Protection Bill has been drafted but was not in force on the date above. Article 14 of the Constitution recognises the dignity of man and the privacy of home, and the Prevention of Electronic Crimes Act 2016 addresses cybercrime. We do not claim GDPR compliance or statutory data-subject rights that do not exist. We offer access, correction, and deletion as Jadeedx's own practice when you contact us.",
        },
      ],
    },
    {
      title: "Account and sign-in data",
      blocks: [
        {
          kind: "ul",
          items: [
            "Name, email, role, optional mobile number, phone-verification time, language preference, and avatar style",
            "When a company is onboarded: company name, NTN, STRN, business address, and province",
            "Passwords stored as bcrypt hashes in our database (not Supabase Auth)",
            "One-time sign-in, sign-up, and password-reset codes stored as hashes, short-lived, with limited attempts",
            "Cloudflare Turnstile on sign-in, sign-up, and password reset, when configured, to reduce automated abuse. Cloudflare receives browser and connection signals for that check",
          ],
        },
      ],
    },
    {
      title: "Business records your company enters",
      blocks: [
        {
          kind: "p",
          text: "Your company controls the content it types or uploads. That may include:",
        },
        {
          kind: "ul",
          items: [
            "Company profile: name, NTN, STRN, address, phone, email, province, FBR POS identifier, logo, and bank account details",
            "Customers and vendors, including CNIC, tax registration details, contact names, phone and WhatsApp numbers, and email addresses",
            "Invoices, purchase documents, line items, and related financial records",
            "Collections: receivables, payments, billing notes, and uploaded bank statements (PDF, Excel, or CSV)",
            "Catalog items and inventory data",
            "HR and payroll: employee name, CNIC, phone, salary, joining date, payroll runs, advances, overtime, and loans",
            "Files such as imported PDFs and images, and documents added to the WhatsApp assistant's knowledge base",
          ],
        },
      ],
    },
    {
      title: "Email, WhatsApp, and messages",
      blocks: [
        {
          kind: "p",
          text: "**Email.** When your company sends document or billing emails, we transmit recipients, subject, body, and attachments such as the invoice PDF through **Resend**, or through the mailbox your company connects (Gmail through Google sign-in, or SMTP and IMAP). Connection credentials are stored encrypted. For a connected mailbox, we may sync messages to show replies, delivery results, and billing correspondence in the app. Email delivery logs are kept per company.",
        },
        {
          kind: "p",
          text: "**WhatsApp.** We send sign-in codes, password notices, document PDFs, and billing reminders through **Meta WhatsApp**, using either the Amekit Sales and Collect number or your company's own WhatsApp Business account (its access token is stored encrypted). If your company uses the WhatsApp inbox, we receive and store incoming customer messages, photos, documents, voice notes, and delivery and read status from Meta for your company's staff. WhatsApp delivery is best-effort and does not block email if it fails.",
        },
      ],
    },
    {
      title: "FBR digital invoicing",
      blocks: [
        {
          kind: "p",
          text: "When your company fiscalizes a sale invoice, invoice data and the company's FBR bearer token are sent to **PRAL/FBR** APIs. Validate and post request and response payloads are stored on that company's account for audit and support. Outbound FBR traffic may route through a static-IP proxy (Fixie) so PRAL can allow the source IP address.",
        },
      ],
    },
    {
      title: "Optional AI features",
      blocks: [
        {
          kind: "p",
          text: "When AI is enabled for your company, content is sent to the configured provider. Examples include purchase and sales document extraction from PDFs or images, bank statement extraction, Insights and assistant questions, document email drafts, name translation, and WhatsApp AI replies, including image reading and voice-note transcription.",
        },
        {
          kind: "p",
          text: "Providers may include OpenAI, Groq, Google Gemini, Cloudflare Workers AI, Mistral, Cerebras, or Firecrawl, depending on platform settings. Each provider handles the content under its own terms. Provider API keys are stored encrypted server-side. Jadeedx does not train its own models on your records.",
        },
      ],
    },
    {
      title: "Usage and diagnostics",
      blocks: [
        {
          kind: "p",
          text: "To run, secure, and support the service we keep audit events for key actions, per-user daily activity (active time and session counts), per-company storage usage, email and WhatsApp delivery logs, and performance measurements such as CPU time per operation. We use these for support, security, quotas, and cost control, not for advertising.",
        },
      ],
    },
    {
      title: "Avatars",
      blocks: [
        {
          kind: "p",
          text: "User avatars load from **DiceBear**. Your browser requests an image whose seed combines your user id and chosen style, so DiceBear receives that seed and your connection metadata.",
        },
      ],
    },
    {
      title: "Cookies and on-device storage",
      blocks: [
        { kind: "p", text: "We do not use analytics or advertising cookies at this time." },
        {
          kind: "ul",
          items: [
            "`jadeedx_session`: essential session cookie, httpOnly, about 7 days, Secure in production",
            "`jadeedx-locale`: language preference cookie, and the same key in local storage",
            "A short-lived cookie used only while you connect a Google mailbox, to protect the sign-in step",
            "Local storage may also hold theme (`fbr-erp-theme`), cookie-consent choice, sidebar and board layout preferences, PWA install-prompt dismissal, dashboard layout cache, and some Insights and Collections preferences",
          ],
        },
      ],
    },
    {
      title: "Hosting and processors",
      blocks: [
        {
          kind: "p",
          text: "The application runs on **Vercel**. Database records and uploaded files are stored in **Supabase** (PostgreSQL and storage). Production data is hosted in Asia Pacific (Tokyo).",
        },
        {
          kind: "p",
          text: "Data may also be processed in other countries where our providers operate:",
        },
        {
          kind: "ul",
          items: [
            "Resend (email) and Google (Gmail connection)",
            "Meta (WhatsApp)",
            "Cloudflare (Turnstile and Workers AI)",
            "PRAL/FBR, and Fixie as the static-IP proxy for FBR traffic",
            "Any AI provider enabled in platform settings (see Optional AI features)",
          ],
        },
      ],
    },
    {
      title: "Security",
      blocks: [
        {
          kind: "p",
          text: "We use HTTPS, a signed httpOnly session cookie, and bcrypt password hashing. AI provider keys, email connection credentials, and company WhatsApp tokens are encrypted at rest with AES-256-GCM. Each company's records are scoped to its own tenant, and access inside a company follows role-based permissions set by its administrator.",
        },
        {
          kind: "p",
          text: "No system is perfectly secure. If you suspect a problem with your account, tell your administrator and contact {{email}}.",
        },
      ],
    },
    {
      title: "How long we keep data",
      blocks: [
        {
          kind: "p",
          text: "We keep data while your company account is active and as needed to run the service. When Jadeedx deletes a company account, its ERP records, users, and email logs are removed from our systems. Copies held by providers such as Meta, Resend, or an AI provider follow those providers' own retention.",
        },
        {
          kind: "p",
          text: "Your company remains responsible for tax and business records that Pakistani law requires it to retain, so export what you need first. If you install the app as a PWA, the device may cache the app shell, while business records stay on our servers.",
        },
      ],
    },
    {
      title: "Your requests",
      blocks: [
        {
          kind: "p",
          text: "To ask for access, correction, or deletion of your data, email {{email}}. For business records, we may refer you to your company administrator, who controls them. Administrators can deactivate users and export lists such as invoices as CSV.",
        },
      ],
    },
    {
      title: "Children and sale of data",
      blocks: [
        {
          kind: "p",
          text: "Amekit Sales and Collect is not intended for anyone under 18. We do not sell personal data.",
        },
      ],
    },
    {
      title: "Changes and governing law",
      blocks: [
        {
          kind: "p",
          text: "We may update this policy. The date at the top shows when it last changed. This policy is governed by the laws of Pakistan. Questions: {{email}}, {{phone}}.",
        },
      ],
    },
  ],
};

export const PRIVACY_UR: LegalDocument = {
  title: "Privacy Policy",
  updated: "Akhri tabdeeli: 14 December 2026",
  summary:
    "Amekit Sales and Collect kya data jama karta hai, kyun, us ko aur kon sambhalta hai, aur rasai, durustagi ya hazfi ki darkhast kaise karein.",
  highlights: [
    { label: "Aap ke records", text: "Company jo darj karti hai us par us ka ikhtiyar hai. Jadeedx use host karti hai." },
    { label: "Cookies", text: "Analytics ya advertising cookies nahi" },
    { label: "Data farokht", text: "Hum personal data farokht nahi karte" },
    { label: "Hosting", text: "Asia Pacific (Tokyo)" },
  ],
  sections: [
    {
      title: "Amekit Sales and Collect kon chalata hai",
      blocks: [
        {
          kind: "p",
          text: "**Jadeedx (PVT) Limited** **Amekit Sales and Collect** chalati hai, jo Pakistani companies ke liye aik cloud business application hai. Jadeedx software chalati hai, aap ka data host karti hai, aur accounts aur security ka tareeqa tay karti hai.",
        },
        {
          kind: "p",
          text: "Har customer company tay karti hai ke woh apne buyers, suppliers aur staff ke bare mein kya darj karti hai. In karobari records ke liye Jadeedx company ki service provider hai aur unhein sirf ERP faraham karne ke liye process karti hai. Account, security aur service chalane ke data ka istemal Jadeedx khud tay karti hai.",
        },
        { kind: "p", text: "Rabta: {{email}}, {{phone}}." },
        {
          kind: "p",
          text: "Pakistan mein aam personal-data protection qanoon nafiz nahi hua. Personal Data Protection Bill ka masauda tayyar hua lekin oopar di gayi tareekh par woh nafiz nahi tha. Aaeen ka Article 14 insani izzat aur ghar ki privacy ko tasleem karta hai, aur Prevention of Electronic Crimes Act 2016 cybercrime se mutaliq hai. Hum GDPR compliance ya aise statutory data-subject huqooq ka dawa nahi karte jo mojood nahi. Aap ke rabte par hum rasai, durustagi aur hazfi Jadeedx ki apni policy ke tor par faraham karte hain.",
        },
      ],
    },
    {
      title: "Account aur sign-in ka data",
      blocks: [
        {
          kind: "ul",
          items: [
            "Naam, email, role, optional mobile number, phone verification ka waqt, zaban ki pasand, aur avatar style",
            "Company onboard hone par: company ka naam, NTN, STRN, karobari pata, aur province",
            "Passwords hamare database mein bcrypt hash ke tor par mehfooz (Supabase Auth mein nahi)",
            "Aik martaba ke sign-in, sign-up aur password-reset codes hash ki shakal mein, mukhtasir muddat ke liye, mehdood koshishon ke sath",
            "Automated abuse kam karne ke liye, jahan configure ho, sign-in, sign-up aur password reset par Cloudflare Turnstile. Cloudflare is jaanch ke liye browser aur connection ke signals hasil karta hai",
          ],
        },
      ],
    },
    {
      title: "Company ke darj kiye gaye karobari records",
      blocks: [
        {
          kind: "p",
          text: "Aap ki company apne type ya upload kiye gaye content par ikhtiyar rakhti hai. Ismein shamil ho sakta hai:",
        },
        {
          kind: "ul",
          items: [
            "Company profile: naam, NTN, STRN, pata, phone, email, province, FBR POS identifier, logo, aur bank account ki tafseelat",
            "Customers aur vendors, jin mein CNIC, tax registration ki tafseel, rabte ke naam, phone aur WhatsApp numbers, aur email addresses shamil hain",
            "Invoices, purchase documents, line items, aur mutaliqa mali records",
            "Collections: wasooliyan, adaigiyan, billing notes, aur upload kiye gaye bank statements (PDF, Excel ya CSV)",
            "Catalog items aur inventory ka data",
            "HR aur payroll: employee ka naam, CNIC, phone, tankhwah, joining date, payroll runs, advances, overtime, aur loans",
            "Files jaise import kiye gaye PDFs aur images, aur WhatsApp assistant ke knowledge base mein shamil kiye gaye documents",
          ],
        },
      ],
    },
    {
      title: "Email, WhatsApp, aur messages",
      blocks: [
        {
          kind: "p",
          text: "**Email.** Jab aap ki company document ya billing emails bhejti hai, hum recipients, subject, body, aur invoice PDF jaise attachments **Resend** ke zariye, ya us mailbox ke zariye bhejte hain jo company connect karti hai (Google sign-in ke zariye Gmail, ya SMTP aur IMAP). Connection credentials encrypted shakal mein mehfooz hote hain. Connect kiye gaye mailbox ke liye hum jawabat, delivery ke nataij aur billing ka muraslat app mein dikhane ke liye messages sync kar sakte hain. Email delivery logs company ke hisab se rakhe jate hain.",
        },
        {
          kind: "p",
          text: "**WhatsApp.** Hum sign-in codes, password notices, document PDFs aur billing reminders **Meta WhatsApp** ke zariye bhejte hain, Amekit Sales and Collect ke number se ya aap ki company ke apne WhatsApp Business account se (us ka access token encrypted shakal mein mehfooz hota hai). Agar aap ki company WhatsApp inbox istemal karti hai to hum company ke staff ke liye Meta se aane wale customer messages, photos, documents, voice notes, aur delivery aur read status wasool aur mehfooz karte hain. WhatsApp delivery best-effort hai aur nakam ho to email ko nahi rokti.",
        },
      ],
    },
    {
      title: "FBR digital invoicing",
      blocks: [
        {
          kind: "p",
          text: "Jab aap ki company sale invoice ko fiscalize karti hai, to invoice ka data aur company ka FBR bearer token **PRAL/FBR** APIs ko bheje jate hain. Validate aur post ke request aur response payloads audit aur support ke liye us company ke account par mehfooz kiye jate hain. Outbound FBR traffic static-IP proxy (Fixie) se guzar sakta hai taake PRAL source IP address ki ijazat de sake.",
        },
      ],
    },
    {
      title: "Optional AI features",
      blocks: [
        {
          kind: "p",
          text: "Jab aap ki company ke liye AI enable ho, to content configured provider ko bheja jata hai. Misalein: PDF ya image se purchase aur sales documents ka data nikalna, bank statement se data nikalna, Insights aur assistant ke sawalat, document email drafts, naam ka tarjuma, aur WhatsApp AI jawabat, jin mein image parhna aur voice note ki transcription shamil hai.",
        },
        {
          kind: "p",
          text: "Platform settings ke mutabiq providers mein OpenAI, Groq, Google Gemini, Cloudflare Workers AI, Mistral, Cerebras, ya Firecrawl shamil ho sakte hain. Har provider content ko apni shartein ke tahat sambhalta hai. Provider API keys server par encrypted shakal mein mehfooz hoti hain. Jadeedx apne models aap ke records par train nahi karti.",
        },
      ],
    },
    {
      title: "Istemal aur diagnostics",
      blocks: [
        {
          kind: "p",
          text: "Service chalane, mehfooz rakhne aur support ke liye hum ahem amal ke audit events, har user ki rozana activity (active waqt aur session ki tadad), har company ka storage usage, email aur WhatsApp ke delivery logs, aur performance ki paimaish jaise har amal ka CPU waqt rakhte hain. Inhein support, security, quotas aur akhrajat ke control ke liye istemal kiya jata hai, ishtehar ke liye nahi.",
        },
      ],
    },
    {
      title: "Avatars",
      blocks: [
        {
          kind: "p",
          text: "User avatars **DiceBear** se load hote hain. Aap ka browser aik image mangta hai jis ka seed user id aur chuni hui style ko milakar banta hai, is liye DiceBear woh seed aur aap ka connection metadata hasil karta hai.",
        },
      ],
    },
    {
      title: "Cookies aur device par storage",
      blocks: [
        { kind: "p", text: "Hum is waqt analytics ya advertising cookies istemal nahi karte." },
        {
          kind: "ul",
          items: [
            "`jadeedx_session`: zaroori session cookie, httpOnly, taqreeban 7 din, production mein Secure",
            "`jadeedx-locale`: zaban ki pasand ki cookie, aur local storage mein wohi key",
            "Aik mukhtasir muddat ki cookie jo sirf Google mailbox connect karte waqt sign-in ke marhale ko mehfooz rakhne ke liye istemal hoti hai",
            "Local storage mein theme (`fbr-erp-theme`), cookie-consent ka faisla, sidebar aur board layout ki pasand, PWA install prompt ka dismissal, dashboard layout cache, aur kuch Insights aur Collections ki pasand bhi ho sakti hai",
          ],
        },
      ],
    },
    {
      title: "Hosting aur processors",
      blocks: [
        {
          kind: "p",
          text: "Application **Vercel** par chalti hai. Database records aur upload ki gayi files **Supabase** (PostgreSQL aur storage) mein mehfooz hoti hain. Production data Asia Pacific (Tokyo) mein host hota hai.",
        },
        {
          kind: "p",
          text: "Data un dusre mulkon mein bhi process ho sakta hai jahan hamare providers kaam karte hain:",
        },
        {
          kind: "ul",
          items: [
            "Resend (email) aur Google (Gmail connection)",
            "Meta (WhatsApp)",
            "Cloudflare (Turnstile aur Workers AI)",
            "PRAL/FBR, aur FBR traffic ke liye static-IP proxy ke tor par Fixie",
            "Platform settings mein enable koi bhi AI provider (dekhein Optional AI features)",
          ],
        },
      ],
    },
    {
      title: "Security",
      blocks: [
        {
          kind: "p",
          text: "Hum HTTPS, signed httpOnly session cookie, aur bcrypt password hashing istemal karte hain. AI provider keys, email connection credentials aur company ke WhatsApp tokens AES-256-GCM ke sath encrypted shakal mein mehfooz hote hain. Har company ke records us ke apne tenant tak mehdood hain, aur company ke andar rasai us ke admin ke tay kiye gaye role-based permissions ke mutabiq hoti hai.",
        },
        {
          kind: "p",
          text: "Koi bhi nizam mukammal tor par mehfooz nahi hota. Agar aap ko apne account ke bare mein shak ho to apne admin ko batayein aur {{email}} par rabta karein.",
        },
      ],
    },
    {
      title: "Data kitne arse tak rakhte hain",
      blocks: [
        {
          kind: "p",
          text: "Hum data us waqt tak rakhte hain jab tak aap ki company ka account active hai aur service chalane ke liye zaroori hai. Jab Jadeedx kisi company account ko hazf karti hai to us ke ERP records, users aur email logs hamare nizam se hata diye jate hain. Meta, Resend ya AI provider jaise providers ke paas maujood copies un ki apni retention ke tabe hain.",
        },
        {
          kind: "p",
          text: "Pakistani qanoon ke tahat jo tax aur karobari records company ko rakhne hote hain, un ki zimedari company ki hai, is liye pehle jo chahiye export kar lein. Agar aap app ko PWA ke tor par install karte hain, to device app shell cache kar sakta hai; karobari records hamare servers par hi rehte hain.",
        },
      ],
    },
    {
      title: "Aap ki darkhastein",
      blocks: [
        {
          kind: "p",
          text: "Apne data tak rasai, durustagi ya hazfi ki darkhast ke liye {{email}} par email karein. Karobari records ke liye hum aap ko company ke admin ke paas bhej sakte hain jo un par ikhtiyar rakhta hai. Admins users ko deactivate kar sakte hain aur invoices jaisi fehristein CSV mein export kar sakte hain.",
        },
      ],
    },
    {
      title: "Bachche aur data ki farokht",
      blocks: [
        {
          kind: "p",
          text: "Amekit Sales and Collect 18 saal se kam umar ke kisi bhi shakhs ke liye nahi hai. Hum personal data farokht nahi karte.",
        },
      ],
    },
    {
      title: "Tabdeeliyan aur qanooni daira-e-ikhtiyar",
      blocks: [
        {
          kind: "p",
          text: "Hum yeh policy update kar sakte hain. Oopar di gayi tareekh batati hai ke yeh aakhri baar kab badli. Yeh policy Pakistan ke qawaneen ke tabe hai. Sawalat: {{email}}, {{phone}}.",
        },
      ],
    },
  ],
};

export const PRIVACY_UR_AR: LegalDocument = {
  title: "رازداری کی پالیسی",
  updated: "آخری ترمیم: 14 دسمبر 2026",
  summary:
    "Amekit Sales and Collect کیا ڈیٹا جمع کرتا ہے، کیوں، اسے اور کون سنبھالتا ہے، اور رسائی، درستگی یا حذف کی درخواست کیسے کریں۔",
  highlights: [
    { label: "آپ کے ریکارڈ", text: "کمپنی جو کچھ درج کرتی ہے اس پر اسی کا اختیار ہے۔ Jadeedx اسے ہوسٹ کرتی ہے۔" },
    { label: "کوکیز", text: "انیلیٹکس یا اشتہاری کوکیز نہیں" },
    { label: "ڈیٹا کی فروخت", text: "ہم ذاتی ڈیٹا فروخت نہیں کرتے" },
    { label: "ہوسٹنگ", text: "Asia Pacific (Tokyo)" },
  ],
  sections: [
    {
      title: "Amekit Sales and Collect کون چلاتا ہے",
      blocks: [
        {
          kind: "p",
          text: "**Jadeedx (PVT) Limited** **Amekit Sales and Collect** چلاتی ہے، جو پاکستانی کمپنیوں کے لیے ایک کلاؤڈ کاروباری ایپلیکیشن ہے۔ Jadeedx سافٹ ویئر چلاتی ہے، آپ کا ڈیٹا ہوسٹ کرتی ہے، اور اکاؤنٹس اور سیکیورٹی کا طریقہ طے کرتی ہے۔",
        },
        {
          kind: "p",
          text: "ہر گاہک کمپنی طے کرتی ہے کہ وہ اپنے خریداروں، سپلائرز اور عملے کے بارے میں کیا درج کرتی ہے۔ ان کاروباری ریکارڈز کے لیے Jadeedx کمپنی کی سروس فراہم کنندہ ہے اور انہیں صرف ERP فراہم کرنے کے لیے پروسیس کرتی ہے۔ اکاؤنٹ، سیکیورٹی اور سروس چلانے کے ڈیٹا کا استعمال Jadeedx خود طے کرتی ہے۔",
        },
        { kind: "p", text: "رابطہ: {{email}}، {{phone}}۔" },
        {
          kind: "p",
          text: "پاکستان میں ذاتی ڈیٹا کے تحفظ کا کوئی عمومی قانون نافذ نہیں ہوا۔ ذاتی ڈیٹا تحفظ بل کا مسودہ تیار ہوا مگر اوپر دی گئی تاریخ پر وہ نافذ نہیں تھا۔ آئین کا آرٹیکل 14 انسانی وقار اور گھر کی رازداری کو تسلیم کرتا ہے، اور الیکٹرانک جرائم کی روک تھام ایکٹ 2016 سائبر جرائم سے متعلق ہے۔ ہم GDPR کی تعمیل یا ایسے قانونی حقوق کا دعویٰ نہیں کرتے جو موجود نہیں۔ آپ کے رابطہ کرنے پر ہم رسائی، درستگی اور حذف کی سہولت Jadeedx کی اپنی پالیسی کے طور پر فراہم کرتے ہیں۔",
        },
      ],
    },
    {
      title: "اکاؤنٹ اور سائن ان کا ڈیٹا",
      blocks: [
        {
          kind: "ul",
          items: [
            "نام، ای میل، کردار، اختیاری موبائل نمبر، فون کی تصدیق کا وقت، زبان کی ترجیح، اور اوتار اسٹائل",
            "کمپنی کے آن بورڈ ہونے پر: کمپنی کا نام، NTN، STRN، کاروباری پتہ، اور صوبہ",
            "پاس ورڈز ہمارے ڈیٹا بیس میں bcrypt ہیش کے طور پر محفوظ (Supabase Auth میں نہیں)",
            "ایک بار کے سائن ان، سائن اپ اور پاس ورڈ ری سیٹ کوڈز ہیش شکل میں، مختصر مدت کے لیے، محدود کوششوں کے ساتھ",
            "خودکار غلط استعمال کم کرنے کے لیے، جہاں ترتیب دیا گیا ہو، سائن ان، سائن اپ اور پاس ورڈ ری سیٹ پر Cloudflare Turnstile۔ Cloudflare اس جانچ کے لیے براؤزر اور کنکشن کے اشارے حاصل کرتا ہے",
          ],
        },
      ],
    },
    {
      title: "کمپنی کے درج کردہ کاروباری ریکارڈز",
      blocks: [
        {
          kind: "p",
          text: "آپ کی کمپنی اپنے ٹائپ یا اپ لوڈ کیے گئے مواد پر اختیار رکھتی ہے۔ اس میں یہ شامل ہو سکتا ہے:",
        },
        {
          kind: "ul",
          items: [
            "کمپنی پروفائل: نام، NTN، STRN، پتہ، فون، ای میل، صوبہ، FBR POS شناخت کنندہ، لوگو، اور بینک اکاؤنٹ کی تفصیلات",
            "گاہک اور وینڈرز، جن میں CNIC، ٹیکس رجسٹریشن کی تفصیلات، رابطے کے نام، فون اور WhatsApp نمبر، اور ای میل پتے شامل ہیں",
            "انوائسز، خریداری کی دستاویزات، لائن آئٹمز، اور متعلقہ مالی ریکارڈز",
            "کلیکشنز: وصولیاں، ادائیگیاں، بلنگ نوٹس، اور اپ لوڈ کیے گئے بینک اسٹیٹمنٹس (PDF، Excel یا CSV)",
            "کیٹلاگ آئٹمز اور انوینٹری کا ڈیٹا",
            "HR اور پے رول: ملازم کا نام، CNIC، فون، تنخواہ، شمولیت کی تاریخ، پے رول رنز، ایڈوانسز، اوور ٹائم، اور قرضے",
            "فائلیں جیسے امپورٹ کیے گئے PDF اور تصاویر، اور WhatsApp اسسٹنٹ کے نالج بیس میں شامل کی گئی دستاویزات",
          ],
        },
      ],
    },
    {
      title: "ای میل، WhatsApp، اور پیغامات",
      blocks: [
        {
          kind: "p",
          text: "**ای میل۔** جب آپ کی کمپنی دستاویزی یا بلنگ ای میلز بھیجتی ہے، تو ہم وصول کنندگان، موضوع، متن، اور انوائس PDF جیسے منسلکات **Resend** کے ذریعے، یا اس میل باکس کے ذریعے بھیجتے ہیں جسے کمپنی منسلک کرتی ہے (Google سائن ان کے ذریعے Gmail، یا SMTP اور IMAP)۔ کنکشن کی اسناد انکرپٹڈ شکل میں محفوظ ہوتی ہیں۔ منسلک میل باکس کے لیے ہم جوابات، ڈیلیوری کے نتائج اور بلنگ کی خط و کتابت ایپ میں دکھانے کے لیے پیغامات سنک کر سکتے ہیں۔ ای میل ڈیلیوری لاگز کمپنی کے مطابق رکھے جاتے ہیں۔",
        },
        {
          kind: "p",
          text: "**WhatsApp۔** ہم سائن ان کوڈز، پاس ورڈ کی اطلاعات، دستاویزی PDF اور بلنگ کی یاد دہانیاں **Meta WhatsApp** کے ذریعے بھیجتے ہیں، Amekit Sales and Collect کے نمبر سے یا آپ کی کمپنی کے اپنے WhatsApp Business اکاؤنٹ سے (اس کا ایکسیس ٹوکن انکرپٹڈ شکل میں محفوظ ہوتا ہے)۔ اگر آپ کی کمپنی WhatsApp ان باکس استعمال کرتی ہے تو ہم کمپنی کے عملے کے لیے Meta سے آنے والے گاہکوں کے پیغامات، تصاویر، دستاویزات، وائس نوٹس، اور ڈیلیوری اور ریڈ اسٹیٹس وصول اور محفوظ کرتے ہیں۔ WhatsApp ڈیلیوری بہترین کوشش پر مبنی ہے اور ناکامی کی صورت میں ای میل کو نہیں روکتی۔",
        },
      ],
    },
    {
      title: "FBR ڈیجیٹل انوائسنگ",
      blocks: [
        {
          kind: "p",
          text: "جب آپ کی کمپنی سیل انوائس کو فسکلائز کرتی ہے، تو انوائس کا ڈیٹا اور کمپنی کا FBR بیئرر ٹوکن **PRAL/FBR** APIs کو بھیجا جاتا ہے۔ ویلیڈیٹ اور پوسٹ کی درخواستوں اور جوابات کے پے لوڈز آڈٹ اور سپورٹ کے لیے اس کمپنی کے اکاؤنٹ پر محفوظ کیے جاتے ہیں۔ آؤٹ باؤنڈ FBR ٹریفک اسٹیٹک IP پراکسی (Fixie) سے گزر سکتی ہے تاکہ PRAL سورس IP ایڈریس کی اجازت دے سکے۔",
        },
      ],
    },
    {
      title: "اختیاری AI کی خصوصیات",
      blocks: [
        {
          kind: "p",
          text: "جب آپ کی کمپنی کے لیے AI فعال ہو، تو مواد ترتیب شدہ فراہم کنندہ کو بھیجا جاتا ہے۔ مثالیں: PDF یا تصویر سے خریداری اور سیلز دستاویزات کا ڈیٹا نکالنا، بینک اسٹیٹمنٹ سے ڈیٹا نکالنا، انسائٹس اور اسسٹنٹ کے سوالات، دستاویزی ای میل کے مسودے، نام کا ترجمہ، اور WhatsApp AI جوابات، جن میں تصویر پڑھنا اور وائس نوٹ کی ٹرانسکرپشن شامل ہے۔",
        },
        {
          kind: "p",
          text: "پلیٹ فارم کی ترتیبات کے مطابق فراہم کنندگان میں OpenAI، Groq، Google Gemini، Cloudflare Workers AI، Mistral، Cerebras، یا Firecrawl شامل ہو سکتے ہیں۔ ہر فراہم کنندہ مواد کو اپنی شرائط کے تحت سنبھالتا ہے۔ فراہم کنندہ کی API keys سرور پر انکرپٹڈ شکل میں محفوظ ہوتی ہیں۔ Jadeedx اپنے ماڈلز آپ کے ریکارڈز پر ٹرین نہیں کرتی۔",
        },
      ],
    },
    {
      title: "استعمال اور تشخیص",
      blocks: [
        {
          kind: "p",
          text: "سروس چلانے، محفوظ رکھنے اور سپورٹ کے لیے ہم اہم کارروائیوں کے آڈٹ ایونٹس، ہر صارف کی روزانہ سرگرمی (فعال وقت اور سیشنز کی تعداد)، ہر کمپنی کا اسٹوریج استعمال، ای میل اور WhatsApp کے ڈیلیوری لاگز، اور کارکردگی کی پیمائش جیسے ہر عمل کا CPU وقت رکھتے ہیں۔ انہیں سپورٹ، سیکیورٹی، کوٹے اور اخراجات کے کنٹرول کے لیے استعمال کیا جاتا ہے، اشتہارات کے لیے نہیں۔",
        },
      ],
    },
    {
      title: "اوتار",
      blocks: [
        {
          kind: "p",
          text: "صارف کے اوتار **DiceBear** سے لوڈ ہوتے ہیں۔ آپ کا براؤزر ایک تصویر مانگتا ہے جس کا سیڈ صارف آئی ڈی اور منتخب اسٹائل کو ملا کر بنتا ہے، اس لیے DiceBear وہ سیڈ اور آپ کے کنکشن کا میٹا ڈیٹا حاصل کرتا ہے۔",
        },
      ],
    },
    {
      title: "کوکیز اور ڈیوائس پر اسٹوریج",
      blocks: [
        { kind: "p", text: "ہم فی الحال انیلیٹکس یا اشتہاری کوکیز استعمال نہیں کرتے۔" },
        {
          kind: "ul",
          items: [
            "`jadeedx_session`: ضروری سیشن کوکی، httpOnly، تقریباً 7 دن، پروڈکشن میں Secure",
            "`jadeedx-locale`: زبان کی ترجیح کی کوکی، اور لوکل اسٹوریج میں وہی کی",
            "ایک مختصر مدت کی کوکی جو صرف Google میل باکس منسلک کرتے وقت سائن ان کے مرحلے کو محفوظ رکھنے کے لیے استعمال ہوتی ہے",
            "لوکل اسٹوریج میں تھیم (`fbr-erp-theme`)، کوکی کی رضامندی کا فیصلہ، سائیڈ بار اور بورڈ لے آؤٹ کی ترجیحات، PWA انسٹال پرامپٹ کا بند کرنا، ڈیش بورڈ لے آؤٹ کیش، اور کچھ انسائٹس اور کلیکشنز کی ترجیحات بھی ہو سکتی ہیں",
          ],
        },
      ],
    },
    {
      title: "ہوسٹنگ اور پروسیسرز",
      blocks: [
        {
          kind: "p",
          text: "ایپلیکیشن **Vercel** پر چلتی ہے۔ ڈیٹا بیس ریکارڈز اور اپ لوڈ کی گئی فائلیں **Supabase** (PostgreSQL اور اسٹوریج) میں محفوظ ہوتی ہیں۔ پروڈکشن ڈیٹا Asia Pacific (Tokyo) میں ہوسٹ ہوتا ہے۔",
        },
        {
          kind: "p",
          text: "ڈیٹا ان دوسرے ملکوں میں بھی پروسیس ہو سکتا ہے جہاں ہمارے فراہم کنندگان کام کرتے ہیں:",
        },
        {
          kind: "ul",
          items: [
            "Resend (ای میل) اور Google (Gmail کنکشن)",
            "Meta (WhatsApp)",
            "Cloudflare (Turnstile اور Workers AI)",
            "PRAL/FBR، اور FBR ٹریفک کے لیے اسٹیٹک IP پراکسی کے طور پر Fixie",
            "پلیٹ فارم کی ترتیبات میں فعال کوئی بھی AI فراہم کنندہ (دیکھیں اختیاری AI کی خصوصیات)",
          ],
        },
      ],
    },
    {
      title: "سیکیورٹی",
      blocks: [
        {
          kind: "p",
          text: "ہم HTTPS، دستخط شدہ httpOnly سیشن کوکی، اور bcrypt پاس ورڈ ہیشنگ استعمال کرتے ہیں۔ AI فراہم کنندہ کی keys، ای میل کنکشن کی اسناد اور کمپنی کے WhatsApp ٹوکنز AES-256-GCM کے ساتھ انکرپٹڈ شکل میں محفوظ ہوتے ہیں۔ ہر کمپنی کے ریکارڈز اس کے اپنے ٹیننٹ تک محدود ہیں، اور کمپنی کے اندر رسائی اس کے ایڈمن کے طے کردہ کردار پر مبنی اجازتوں کے مطابق ہوتی ہے۔",
        },
        {
          kind: "p",
          text: "کوئی بھی نظام مکمل طور پر محفوظ نہیں ہوتا۔ اگر آپ کو اپنے اکاؤنٹ کے بارے میں شبہ ہو تو اپنے ایڈمن کو بتائیں اور {{email}} پر رابطہ کریں۔",
        },
      ],
    },
    {
      title: "ڈیٹا کتنی مدت تک رکھا جاتا ہے",
      blocks: [
        {
          kind: "p",
          text: "ہم ڈیٹا اس وقت تک رکھتے ہیں جب تک آپ کی کمپنی کا اکاؤنٹ فعال ہے اور سروس چلانے کے لیے ضروری ہے۔ جب Jadeedx کسی کمپنی اکاؤنٹ کو حذف کرتی ہے تو اس کے ERP ریکارڈز، صارفین اور ای میل لاگز ہمارے نظام سے ہٹا دیے جاتے ہیں۔ Meta، Resend یا کسی AI فراہم کنندہ جیسے فراہم کنندگان کے پاس موجود کاپیاں ان کی اپنی برقراری کی پالیسی کے تابع ہیں۔",
        },
        {
          kind: "p",
          text: "پاکستانی قانون کے تحت جو ٹیکس اور کاروباری ریکارڈز رکھنا ضروری ہے، اس کی ذمہ داری کمپنی پر ہے، اس لیے پہلے جو چاہیے برآمد کر لیں۔ اگر آپ ایپ کو PWA کے طور پر انسٹال کرتے ہیں، تو ڈیوائس ایپ شیل کو کیش کر سکتا ہے؛ کاروباری ریکارڈز ہمارے سرورز پر ہی رہتے ہیں۔",
        },
      ],
    },
    {
      title: "آپ کی درخواستیں",
      blocks: [
        {
          kind: "p",
          text: "اپنے ڈیٹا تک رسائی، درستگی یا حذف کی درخواست کے لیے {{email}} پر ای میل کریں۔ کاروباری ریکارڈز کے لیے ہم آپ کو کمپنی کے ایڈمن کے پاس بھیج سکتے ہیں جو ان پر اختیار رکھتا ہے۔ ایڈمن صارفین کو غیر فعال کر سکتے ہیں اور انوائسز جیسی فہرستیں CSV میں برآمد کر سکتے ہیں۔",
        },
      ],
    },
    {
      title: "بچے اور ڈیٹا کی فروخت",
      blocks: [
        {
          kind: "p",
          text: "Amekit Sales and Collect 18 سال سے کم عمر کسی کے لیے نہیں ہے۔ ہم ذاتی ڈیٹا فروخت نہیں کرتے۔",
        },
      ],
    },
    {
      title: "تبدیلیاں اور قانونی دائرہ اختیار",
      blocks: [
        {
          kind: "p",
          text: "ہم یہ پالیسی اپ ڈیٹ کر سکتے ہیں۔ اوپر دی گئی تاریخ بتاتی ہے کہ یہ آخری بار کب بدلی گئی۔ یہ پالیسی پاکستان کے قوانین کے تابع ہے۔ سوالات: {{email}}، {{phone}}۔",
        },
      ],
    },
  ],
};
