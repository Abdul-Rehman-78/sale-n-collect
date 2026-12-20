import type { LegalDocument } from "@/lib/legal/legal-types";

export const TERMS_EN: LegalDocument = {
  title: "Terms and Conditions",
  updated: "Last updated: 14 December 2026",
  summary:
    "The rules for using Amekit Sales and Collect. Your company owns its business records. Jadeedx runs the software and is not your tax adviser.",
  highlights: [
    { label: "Who we are", text: "Jadeedx (PVT) Limited operates Amekit Sales and Collect" },
    { label: "Your records", text: "Your company owns what it enters" },
    { label: "Questions", text: "{{email}}" },
  ],
  sections: [
    {
      title: "Acceptance",
      blocks: [
        {
          kind: "p",
          text: 'By accessing or using **Amekit Sales and Collect**, operated by **Jadeedx (PVT) Limited** ("Jadeedx"), you agree to these Terms. If you use the service for a company, you confirm that you are at least 18 and are allowed to act for that company. If you do not agree, do not use the service.',
        },
        {
          kind: "p",
          text: "Access normally comes from an invitation by your company administrator, or from onboarding with Jadeedx. Public self-signup stays closed unless the platform enables it.",
        },
      ],
    },
    {
      title: "The service",
      blocks: [
        {
          kind: "p",
          text: "Amekit Sales and Collect is a cloud business application for Pakistani companies. Depending on the modules enabled for your company, it covers sales and purchase documents, inventory, payroll and HR, Collections (receivables, bank statement import, and billing by email and WhatsApp), a WhatsApp inbox, Insights and reports, and optional FBR digital invoicing and AI-assisted features.",
        },
        {
          kind: "p",
          text: "Modules are enabled per company. Features may change, be added, or be removed as the product evolves.",
        },
      ],
    },
    {
      title: "Accounts and your responsibilities",
      blocks: [
        {
          kind: "ul",
          items: [
            "Keep company tax IDs, customer and vendor data, and invoice details accurate",
            "Keep login credentials private and do not share one account between people",
            "Invite only people who are allowed to see your company's data, and deactivate users who leave",
            "Tell your administrator right away if you suspect unauthorised access",
            "Upload only content you have the right to use",
            "Follow the tax, employment, privacy, and messaging laws that apply to the data you enter and send",
          ],
        },
      ],
    },
    {
      title: "Acceptable use",
      blocks: [
        { kind: "p", text: "You agree not to:" },
        {
          kind: "ul",
          items: [
            "Use the service for anything unlawful, or to send spam or unwanted messages",
            "Try to break, probe, overload, or bypass the security or limits of the service, including plan, seat, and storage limits",
            "Copy, reverse engineer, or resell the software",
            "Access another company's data",
          ],
        },
      ],
    },
    {
      title: "FBR digital invoicing",
      blocks: [
        {
          kind: "p",
          text: "Jadeedx is not the Federal Board of Revenue and is not your tax adviser. The service helps transmit invoice data to PRAL when your company configures its tokens and chooses to fiscalize. A submission may be rejected or delayed. Sandbox testing is not a production filing.",
        },
        {
          kind: "p",
          text: "Your company keeps its FBR tokens confidential and is responsible for the invoices it submits. Penalties or interest caused by wrong or late data stay with your company.",
        },
      ],
    },
    {
      title: "AI features",
      blocks: [
        {
          kind: "p",
          text: "Optional AI output may be incomplete or wrong. Examples include document and bank statement extraction, Insights and assistant answers, email drafts, and WhatsApp replies. It is not professional tax, legal, or accounting advice. Your company must review anything material before relying on it.",
        },
        {
          kind: "p",
          text: "If your company turns on automatic WhatsApp AI replies, your company is responsible for how they are set up and for reviewing what is sent to its customers.",
        },
      ],
    },
    {
      title: "Email and WhatsApp",
      blocks: [
        {
          kind: "p",
          text: "Your company is responsible for having a proper basis to email or WhatsApp its customers, vendors, and staff using the contact details stored in the ERP.",
        },
        {
          kind: "p",
          text: "WhatsApp messages sent from your company's own WhatsApp Business account, and mail sent through a mailbox your company connects, also fall under Meta's, Google's, or your mail provider's terms. Delivery is best-effort and is not guaranteed.",
        },
      ],
    },
    {
      title: "Collections and financial records",
      blocks: [
        {
          kind: "p",
          text: "Collections, balances, payment matching, and bank statement import are tools to help you keep your own records. Review imported or AI-matched entries before you apply them. They are not accounting, audit, or legal advice. Jadeedx does not collect payments from your customers or hold your money.",
        },
      ],
    },
    {
      title: "Plans, fees and suspension",
      blocks: [
        {
          kind: "p",
          text: "Each company has a plan that sets its modules, team seats, and other limits, such as storage. Fees, if any, are published or agreed outside the app. There is no in-product checkout.",
        },
        {
          kind: "p",
          text: "Jadeedx may suspend or limit a company that does not pay an agreed fee or that breaks these Terms. A company administrator can also deactivate a user's sign-in.",
        },
      ],
    },
    {
      title: "Your content and our software",
      blocks: [
        {
          kind: "p",
          text: "The software and Amekit Sales and Collect branding belong to Jadeedx (PVT) Limited. Business records, logos, and other content your company uploads remain your company's. Jadeedx may host and process that content only to operate the service.",
        },
      ],
    },
    {
      title: "Availability",
      blocks: [
        {
          kind: "p",
          text: "We aim for reliable service but do not promise uninterrupted access. Maintenance, outages at Vercel, Supabase, PRAL, Meta, Google, email or AI providers, or events outside our reasonable control may affect availability. Export the records you need to keep your own copies.",
        },
      ],
    },
    {
      title: "Limitation of liability",
      blocks: [
        {
          kind: "p",
          text: 'Amekit Sales and Collect is provided "as is" to the maximum extent permitted by law. Jadeedx is not liable for FBR penalties or other government action caused by data your company entered or submitted, or for indirect, incidental, or consequential loss.',
        },
        {
          kind: "p",
          text: "Where liability cannot be excluded, Jadeedx's total liability for any claim is limited to the fees that company paid Jadeedx in the twelve months before the claim. That cap does not apply to fraud, and nothing in these Terms limits liability that the law does not allow to be limited.",
        },
      ],
    },
    {
      title: "Indemnity",
      blocks: [
        {
          kind: "p",
          text: "Your company will indemnify and hold Jadeedx harmless from claims arising from unlawful content, messaging without proper consent, or inaccurate tax filings your company submitted through the service, except to the extent caused by Jadeedx's fraud or wilful misconduct.",
        },
      ],
    },
    {
      title: "Termination and data",
      blocks: [
        {
          kind: "p",
          text: "Either side may stop using the service. While your account is active, your company can export invoices and related lists (for example as CSV). To request account or data deletion, contact {{email}}.",
        },
        {
          kind: "p",
          text: "Records that Pakistani law requires your company to keep remain your company's responsibility. See the Privacy Policy for how deletion works.",
        },
      ],
    },
    {
      title: "Changes to these Terms",
      blocks: [
        {
          kind: "p",
          text: "We may update these Terms. The date at the top shows when they last changed. Continuing to use the service after that date means you accept the updated Terms.",
        },
      ],
    },
    {
      title: "Governing law and contact",
      blocks: [
        {
          kind: "p",
          text: "These Terms are governed by the laws of Pakistan. Disputes are subject to the courts of Pakistan. Contact: {{email}}, {{phone}}.",
        },
      ],
    },
  ],
};

export const TERMS_UR_AR: LegalDocument = {
  title: "شرائط و ضوابط",
  updated: "آخری ترمیم: 14 دسمبر 2026",
  summary:
    "Amekit Sales and Collect کے استعمال کے اصول۔ آپ کی کمپنی کے کاروباری ریکارڈ اسی کی ملکیت ہیں۔ Jadeedx سافٹ ویئر چلاتی ہے اور آپ کی ٹیکس مشیر نہیں۔",
  highlights: [
    { label: "ہم کون ہیں", text: "Jadeedx (PVT) Limited، Amekit Sales and Collect چلاتی ہے" },
    { label: "آپ کے ریکارڈ", text: "جو کچھ آپ کی کمپنی درج کرتی ہے وہ اسی کا ہے" },
    { label: "سوالات", text: "{{email}}" },
  ],
  sections: [
    {
      title: "قبولیت",
      blocks: [
        {
          kind: "p",
          text: '**Amekit Sales and Collect** تک رسائی یا استعمال کرکے، جسے **Jadeedx (PVT) Limited** ("Jadeedx") چلاتی ہے، آپ ان شرائط سے اتفاق کرتے ہیں۔ اگر آپ کسی کمپنی کے لیے سروس استعمال کرتے ہیں تو آپ تصدیق کرتے ہیں کہ آپ کی عمر کم از کم 18 سال ہے اور آپ اس کمپنی کی طرف سے عمل کرنے کے مجاز ہیں۔ اگر آپ متفق نہیں تو سروس استعمال نہ کریں۔',
        },
        {
          kind: "p",
          text: "رسائی عام طور پر آپ کی کمپنی کے ایڈمن کی دعوت سے، یا Jadeedx کے ساتھ آن بورڈنگ کے ذریعے ملتی ہے۔ پلیٹ فارم اجازت نہ دے تو عوامی خود رجسٹریشن بند رہتی ہے۔",
        },
      ],
    },
    {
      title: "سروس کیا ہے",
      blocks: [
        {
          kind: "p",
          text: "Amekit Sales and Collect پاکستانی کمپنیوں کے لیے ایک کلاؤڈ کاروباری ایپلیکیشن ہے۔ آپ کی کمپنی کے لیے فعال ماڈیولز کے مطابق اس میں سیلز اور خریداری کی دستاویزات، انوینٹری، پے رول اور HR، کلیکشنز (وصولیاں، بینک اسٹیٹمنٹ امپورٹ، اور ای میل اور WhatsApp کے ذریعے بلنگ)، WhatsApp ان باکس، انسائٹس اور رپورٹس، اور اختیاری FBR ڈیجیٹل انوائسنگ اور AI کی مدد سے چلنے والی خصوصیات شامل ہیں۔",
        },
        {
          kind: "p",
          text: "ماڈیولز ہر کمپنی کے لیے الگ فعال ہوتے ہیں۔ پروڈکٹ کی ترقی کے ساتھ خصوصیات بدل، شامل یا ہٹائی جا سکتی ہیں۔",
        },
      ],
    },
    {
      title: "اکاؤنٹس اور آپ کی ذمہ داریاں",
      blocks: [
        {
          kind: "ul",
          items: [
            "کمپنی کے ٹیکس نمبر، گاہک اور وینڈر کا ڈیٹا، اور انوائس کی تفصیلات درست رکھیں",
            "لاگ اِن کی معلومات نجی رکھیں اور ایک اکاؤنٹ کئی لوگوں میں شیئر نہ کریں",
            "صرف ان لوگوں کو مدعو کریں جنہیں آپ کی کمپنی کا ڈیٹا دیکھنے کی اجازت ہو، اور جو لوگ چھوڑ جائیں انہیں غیر فعال کر دیں",
            "کسی غیر مجاز رسائی کا شبہ ہو تو فوراً اپنے ایڈمن کو بتائیں",
            "صرف وہی مواد اپ لوڈ کریں جسے استعمال کرنے کا آپ کو حق ہو",
            "جو ڈیٹا آپ درج اور بھیجتے ہیں اس پر لاگو ٹیکس، ملازمت، رازداری اور پیغام رسانی کے قوانین کی پابندی کریں",
          ],
        },
      ],
    },
    {
      title: "قابلِ قبول استعمال",
      blocks: [
        { kind: "p", text: "آپ اتفاق کرتے ہیں کہ آپ یہ نہیں کریں گے:" },
        {
          kind: "ul",
          items: [
            "سروس کو کسی غیر قانونی مقصد کے لیے، یا اسپام اور ناپسندیدہ پیغامات بھیجنے کے لیے استعمال کرنا",
            "سروس کی سیکیورٹی یا حدود، بشمول پلان، نشستوں اور اسٹوریج کی حدود، کو توڑنے، جانچنے، اوورلوڈ کرنے یا نظرانداز کرنے کی کوشش کرنا",
            "سافٹ ویئر کی نقل، ریورس انجینئرنگ، یا دوبارہ فروخت کرنا",
            "کسی دوسری کمپنی کے ڈیٹا تک رسائی حاصل کرنا",
          ],
        },
      ],
    },
    {
      title: "FBR ڈیجیٹل انوائسنگ",
      blocks: [
        {
          kind: "p",
          text: "Jadeedx وفاقی بورڈ آف ریونیو نہیں اور نہ ہی آپ کی ٹیکس مشیر ہے۔ جب آپ کی کمپنی اپنے ٹوکن ترتیب دے کر فسکلائزیشن کا انتخاب کرتی ہے تو یہ سروس انوائس ڈیٹا کو PRAL تک پہنچانے میں مدد دیتی ہے۔ کوئی جمع کرائی گئی دستاویز مسترد یا تاخیر کا شکار ہو سکتی ہے۔ سینڈ باکس ٹیسٹنگ پروڈکشن فائلنگ نہیں ہے۔",
        },
        {
          kind: "p",
          text: "آپ کی کمپنی اپنے FBR ٹوکن خفیہ رکھتی ہے اور اپنی جمع کردہ انوائسز کی خود ذمہ دار ہے۔ غلط یا تاخیر سے دیے گئے ڈیٹا سے ہونے والے جرمانے یا سود آپ کی کمپنی کی ذمہ داری ہیں۔",
        },
      ],
    },
    {
      title: "AI کی خصوصیات",
      blocks: [
        {
          kind: "p",
          text: "AI کا اختیاری نتیجہ نامکمل یا غلط ہو سکتا ہے۔ مثالیں: دستاویز اور بینک اسٹیٹمنٹ سے ڈیٹا نکالنا، انسائٹس اور اسسٹنٹ کے جوابات، ای میل کے مسودے، اور WhatsApp کے جوابات۔ یہ پیشہ ورانہ ٹیکس، قانونی یا اکاؤنٹنگ مشورہ نہیں۔ اہم معاملات پر بھروسے سے پہلے آپ کی کمپنی کو اس کا جائزہ لینا چاہیے۔",
        },
        {
          kind: "p",
          text: "اگر آپ کی کمپنی خودکار WhatsApp AI جوابات فعال کرتی ہے تو ان کی ترتیب اور اپنے گاہکوں کو بھیجے جانے والے پیغامات کا جائزہ لینا آپ کی کمپنی کی ذمہ داری ہے۔",
        },
      ],
    },
    {
      title: "ای میل اور WhatsApp",
      blocks: [
        {
          kind: "p",
          text: "ERP میں محفوظ رابطے کی تفصیلات استعمال کرکے اپنے گاہکوں، وینڈرز اور عملے کو ای میل یا WhatsApp بھیجنے کی مناسب بنیاد رکھنا آپ کی کمپنی کی ذمہ داری ہے۔",
        },
        {
          kind: "p",
          text: "آپ کی کمپنی کے اپنے WhatsApp Business اکاؤنٹ سے بھیجے گئے پیغامات، اور کمپنی کے منسلک کردہ میل باکس سے بھیجی گئی ای میل پر Meta، Google یا آپ کے میل فراہم کنندہ کی شرائط بھی لاگو ہوتی ہیں۔ ڈیلیوری بہترین کوشش پر مبنی ہے اور اس کی ضمانت نہیں۔",
        },
      ],
    },
    {
      title: "کلیکشنز اور مالی ریکارڈ",
      blocks: [
        {
          kind: "p",
          text: "کلیکشنز، بیلنس، ادائیگیوں کی مطابقت، اور بینک اسٹیٹمنٹ امپورٹ آپ کو اپنے ریکارڈ رکھنے میں مدد دینے کے اوزار ہیں۔ امپورٹ یا AI سے ملائی گئی اندراجات کو لاگو کرنے سے پہلے ان کا جائزہ لیں۔ یہ اکاؤنٹنگ، آڈٹ یا قانونی مشورہ نہیں۔ Jadeedx آپ کے گاہکوں سے ادائیگیاں وصول نہیں کرتی اور نہ آپ کی رقم اپنے پاس رکھتی ہے۔",
        },
      ],
    },
    {
      title: "پلان، فیس اور معطلی",
      blocks: [
        {
          kind: "p",
          text: "ہر کمپنی کا ایک پلان ہوتا ہے جو اس کے ماڈیولز، ٹیم کی نشستیں اور دیگر حدود، مثلاً اسٹوریج، طے کرتا ہے۔ فیس، اگر ہو، ایپ سے باہر شائع یا طے کی جاتی ہے۔ ایپ میں کوئی چیک آؤٹ نہیں۔",
        },
        {
          kind: "p",
          text: "Jadeedx ایسی کمپنی کو معطل یا محدود کر سکتی ہے جو طے شدہ فیس ادا نہ کرے یا ان شرائط کی خلاف ورزی کرے۔ کمپنی کا ایڈمن کسی صارف کا سائن اِن بھی غیر فعال کر سکتا ہے۔",
        },
      ],
    },
    {
      title: "آپ کا مواد اور ہمارا سافٹ ویئر",
      blocks: [
        {
          kind: "p",
          text: "سافٹ ویئر اور Amekit Sales and Collect کی برانڈنگ Jadeedx (PVT) Limited کی ملکیت ہیں۔ آپ کی کمپنی کے اپ لوڈ کردہ کاروباری ریکارڈ، لوگو اور دیگر مواد اسی کمپنی کے رہتے ہیں۔ Jadeedx یہ مواد صرف سروس چلانے کے لیے ہوسٹ اور پروسیس کر سکتی ہے۔",
        },
      ],
    },
    {
      title: "دستیابی",
      blocks: [
        {
          kind: "p",
          text: "ہم قابلِ اعتماد سروس کے لیے کوشاں ہیں مگر بلا تعطل رسائی کا وعدہ نہیں کرتے۔ دیکھ بھال، Vercel، Supabase، PRAL، Meta، Google، ای میل یا AI فراہم کنندگان کی بندش، یا ہمارے معقول کنٹرول سے باہر کے واقعات دستیابی پر اثر ڈال سکتے ہیں۔ جو ریکارڈ آپ کو رکھنے ہیں ان کی اپنی کاپیاں برآمد کر لیں۔",
        },
      ],
    },
    {
      title: "ذمہ داری کی حد",
      blocks: [
        {
          kind: "p",
          text: 'Amekit Sales and Collect قانون کی اجازت کی حد تک "جیسا ہے" کی بنیاد پر فراہم کیا جاتا ہے۔ آپ کی کمپنی کے درج یا جمع کردہ ڈیٹا سے ہونے والے FBR جرمانوں یا حکومتی کارروائی، یا بالواسطہ، اتفاقی یا نتیجتاً نقصان کے لیے Jadeedx ذمہ دار نہیں۔',
        },
        {
          kind: "p",
          text: "جہاں ذمہ داری خارج نہ کی جا سکے، کسی بھی دعوے پر Jadeedx کی کل ذمہ داری اس دعوے سے پہلے کے بارہ مہینوں میں اس کمپنی کی ادا کردہ فیس تک محدود ہے۔ یہ حد دھوکہ دہی پر لاگو نہیں ہوتی، اور ان شرائط میں کچھ بھی اس ذمہ داری کو محدود نہیں کرتا جسے قانون محدود کرنے کی اجازت نہیں دیتا۔",
        },
      ],
    },
    {
      title: "ہرجانہ / تلافی",
      blocks: [
        {
          kind: "p",
          text: "آپ کی کمپنی غیر قانونی مواد، مناسب رضامندی کے بغیر پیغام رسانی، یا سروس کے ذریعے جمع کرائی گئی غلط ٹیکس فائلنگ سے پیدا ہونے والے دعووں سے Jadeedx کو محفوظ رکھے گی، سوائے اس حد کے جہاں نقصان Jadeedx کی دھوکہ دہی یا جان بوجھ کر کی گئی غلطی سے ہوا ہو۔",
        },
      ],
    },
    {
      title: "اختتام اور ڈیٹا",
      blocks: [
        {
          kind: "p",
          text: "دونوں فریق سروس کا استعمال روک سکتے ہیں۔ اکاؤنٹ فعال ہونے تک آپ کی کمپنی انوائسز اور متعلقہ فہرستیں (مثلاً CSV کی صورت میں) برآمد کر سکتی ہے۔ اکاؤنٹ یا ڈیٹا حذف کروانے کے لیے {{email}} پر رابطہ کریں۔",
        },
        {
          kind: "p",
          text: "جو ریکارڈ پاکستانی قانون کے تحت آپ کی کمپنی کو رکھنا ضروری ہے، اس کی ذمہ داری کمپنی پر ہی رہتی ہے۔ حذف کرنے کا طریقہ جاننے کے لیے رازداری کی پالیسی دیکھیں۔",
        },
      ],
    },
    {
      title: "ان شرائط میں تبدیلیاں",
      blocks: [
        {
          kind: "p",
          text: "ہم یہ شرائط اپ ڈیٹ کر سکتے ہیں۔ اوپر دی گئی تاریخ بتاتی ہے کہ یہ آخری بار کب بدلیں۔ اس تاریخ کے بعد سروس کا استعمال جاری رکھنے کا مطلب ہے کہ آپ اپ ڈیٹ شدہ شرائط قبول کرتے ہیں۔",
        },
      ],
    },
    {
      title: "قانونی دائرہ اختیار اور رابطہ",
      blocks: [
        {
          kind: "p",
          text: "یہ شرائط پاکستان کے قوانین کے تابع ہیں۔ تنازعات پاکستان کی عدالتوں کے دائرہ اختیار میں آتے ہیں۔ رابطہ: {{email}}، {{phone}}۔",
        },
      ],
    },
  ],
};

export const TERMS_UR: LegalDocument = {
  title: "Shartein aur Zabta",
  updated: "Akhri tabdeeli: 14 December 2026",
  summary:
    "Amekit Sales and Collect istemal karne ke usool. Aap ki company ke karobari records usi ki milkiyat hain. Jadeedx software chalati hai aur aap ki tax adviser nahi.",
  highlights: [
    { label: "Hum kon hain", text: "Jadeedx (PVT) Limited, Amekit Sales and Collect chalati hai" },
    { label: "Aap ke records", text: "Jo kuch aap ki company darj karti hai woh usi ka hai" },
    { label: "Sawalat", text: "{{email}}" },
  ],
  sections: [
    {
      title: "Qabooliyat",
      blocks: [
        {
          kind: "p",
          text: '**Amekit Sales and Collect** ko access ya istemal karke, jise **Jadeedx (PVT) Limited** ("Jadeedx") chalati hai, aap in Terms se itifaq karte hain. Agar aap kisi company ke liye service istemal karte hain to aap tasdeeq karte hain ke aap ki umar kam az kam 18 saal hai aur aap us company ki taraf se amal karne ke mujaz hain. Agar aap itifaq nahi karte to service istemal na karein.',
        },
        {
          kind: "p",
          text: "Access aam taur par aap ki company ke admin ki dawat se, ya Jadeedx ke sath onboarding ke zariye milta hai. Public self-signup tab tak band rehta hai jab tak platform ise enable na kare.",
        },
      ],
    },
    {
      title: "Service kya hai",
      blocks: [
        {
          kind: "p",
          text: "Amekit Sales and Collect Pakistani companies ke liye aik cloud business application hai. Aap ki company ke liye enable modules ke mutabiq ismein sales aur purchase documents, inventory, payroll aur HR, Collections (wasooliyan, bank statement import, aur email aur WhatsApp ke zariye billing), WhatsApp inbox, Insights aur reports, aur optional FBR digital invoicing aur AI-assisted features shamil hain.",
        },
        {
          kind: "p",
          text: "Modules har company ke liye alag enable hote hain. Product ki tarakki ke sath features tabdeel, shamil ya khatam ho sakte hain.",
        },
      ],
    },
    {
      title: "Accounts aur aap ki zimedariyan",
      blocks: [
        {
          kind: "ul",
          items: [
            "Company ke tax IDs, customer aur vendor ka data, aur invoice ki tafseelat durust rakhein",
            "Login credentials nijee rakhein aur aik account kai logon mein share na karein",
            "Sirf unhi logon ko invite karein jinhein aap ki company ka data dekhne ki ijazat ho, aur jo log chhor jayein unhein deactivate kar dein",
            "Ghair mujaz access ka shak ho to foran apne admin ko batayein",
            "Sirf woh content upload karein jise istemal karne ka aap ko haq ho",
            "Jo data aap darj aur bhejte hain us par lagu tax, mulazmat, privacy aur message ke qawaneen ki pabandi karein",
          ],
        },
      ],
    },
    {
      title: "Qabil-e-qabool istemal",
      blocks: [
        { kind: "p", text: "Aap itifaq karte hain ke aap yeh nahi karenge:" },
        {
          kind: "ul",
          items: [
            "Service ko kisi ghair qanooni maqsad ke liye, ya spam aur na-pasandeeda messages bhejne ke liye istemal karna",
            "Service ki security ya hadood, bashumool plan, seats aur storage ki hadood, ko todne, jaanchne, overload karne ya nazar-andaz karne ki koshish karna",
            "Software ki naqal, reverse engineering, ya dobara farokht karna",
            "Kisi dusri company ke data tak rasai hasil karna",
          ],
        },
      ],
    },
    {
      title: "FBR digital invoicing",
      blocks: [
        {
          kind: "p",
          text: "Jadeedx Federal Board of Revenue nahi hai aur na hi aap ki tax adviser hai. Jab aap ki company apne tokens set karke fiscalize karne ka faisla karti hai, to yeh service invoice data ko PRAL tak pohanchane mein madad deti hai. Koi submission reject ya late ho sakti hai. Sandbox testing production filing nahi hai.",
        },
        {
          kind: "p",
          text: "Aap ki company apne FBR tokens makhfi rakhti hai aur apni jama karwayi gayi invoices ki khud zimedar hai. Ghalat ya late data se hone wale jurmane ya sood aap ki company ki zimedari hain.",
        },
      ],
    },
    {
      title: "AI features",
      blocks: [
        {
          kind: "p",
          text: "AI ka optional output nakammal ya ghalat ho sakta hai. Misalein: document aur bank statement se data nikalna, Insights aur assistant ke jawabat, email drafts, aur WhatsApp ke jawabat. Yeh professional tax, qanooni ya accounting mashwara nahi hai. Koi bhi ahem cheez par bharosa karne se pehle aap ki company ko us ka jaiza lena chahiye.",
        },
        {
          kind: "p",
          text: "Agar aap ki company khudkar WhatsApp AI jawabat enable karti hai to unki tarteeb aur apne customers ko bheje jane wale messages ka jaiza lena aap ki company ki zimedari hai.",
        },
      ],
    },
    {
      title: "Email aur WhatsApp",
      blocks: [
        {
          kind: "p",
          text: "ERP mein mehfooz rabte ki tafseelat istemal karke apne customers, vendors aur staff ko email ya WhatsApp bhejne ki munasib buniyad rakhna aap ki company ki zimedari hai.",
        },
        {
          kind: "p",
          text: "Aap ki company ke apne WhatsApp Business account se bheje gaye messages, aur company ke connect kiye gaye mailbox se bheji gayi email par Meta, Google ya aap ke mail provider ki shartein bhi lagu hoti hain. Delivery best-effort hai aur us ki zamanat nahi.",
        },
      ],
    },
    {
      title: "Collections aur mali records",
      blocks: [
        {
          kind: "p",
          text: "Collections, balances, payments ki mutabiqat, aur bank statement import aap ko apne records rakhne mein madad dene ke auzar hain. Import ya AI se milaye gaye indraajat ko lagu karne se pehle un ka jaiza lein. Yeh accounting, audit ya qanooni mashwara nahi. Jadeedx aap ke customers se adaigiyan wasool nahi karti aur na aap ki raqam apne paas rakhti hai.",
        },
      ],
    },
    {
      title: "Plan, fees aur suspension",
      blocks: [
        {
          kind: "p",
          text: "Har company ka aik plan hota hai jo us ke modules, team seats aur dusri hadood, masalan storage, tay karta hai. Fees, agar hon, app se bahar shaya ya tay ki jati hain. App mein koi checkout nahi.",
        },
        {
          kind: "p",
          text: "Jadeedx aisi company ko suspend ya mehdood kar sakti hai jo tay shuda fee ada na kare ya in Terms ki khilaf-warzi kare. Company ka admin kisi user ka sign-in bhi band kar sakta hai.",
        },
      ],
    },
    {
      title: "Aap ka content aur hamara software",
      blocks: [
        {
          kind: "p",
          text: "Software aur Amekit Sales and Collect branding Jadeedx (PVT) Limited ki milkiyat hain. Aap ki company ke upload kiye gaye business records, logos aur dusra content aap ki company ka hi rehta hai. Jadeedx yeh content sirf service chalane ke liye host aur process kar sakti hai.",
        },
      ],
    },
    {
      title: "Dastyabi",
      blocks: [
        {
          kind: "p",
          text: "Hum bharosemand service ke liye koshish karte hain lekin bila tatal rasai ka wada nahi karte. Maintenance, Vercel, Supabase, PRAL, Meta, Google, email ya AI providers ki bandish, ya hamare munasib control se bahar ke waqiat dastyabi par asar daal sakte hain. Jo records aap ko rakhne hain un ki apni copies export kar lein.",
        },
      ],
    },
    {
      title: "Zimedari ki had",
      blocks: [
        {
          kind: "p",
          text: 'Amekit Sales and Collect qanoon ki ijazat ki had tak "jaisa hai" ki bunyad par faraham kiya jata hai. Aap ki company ke darj ya jama karwaye gaye data se hone wale FBR jurmanon ya sarkari karwai, ya bilvasta, ittefaqi ya natiji ke nuqsan ke liye Jadeedx zimedar nahi.',
        },
        {
          kind: "p",
          text: "Jahan zimedari khaarij na ki ja sakti ho, wahan kisi bhi dave par Jadeedx ki kul zimedari us dave se pehle ke barah mahinon mein us company ki ada ki gayi fees tak mehdood hai. Yeh had dhoka dahi par lagu nahi hoti, aur in Terms mein kuch bhi us zimedari ko mehdood nahi karta jise qanoon mehdood karne ki ijazat nahi deta.",
        },
      ],
    },
    {
      title: "Talafi (indemnity)",
      blocks: [
        {
          kind: "p",
          text: "Aap ki company ghair qanooni content, munasib razamandi ke baghair message rasani, ya service ke zariye jama karwayi gayi ghalat tax filings se paida hone wale daavon se Jadeedx ko mehfooz rakhegi, siwaye us had ke jahan nuqsan Jadeedx ke dhoka ya jaan boojh kar ki gayi ghalti se hua ho.",
        },
      ],
    },
    {
      title: "Khatma aur data",
      blocks: [
        {
          kind: "p",
          text: "Dono fareeq service ka istemal rok sakte hain. Account active rehne tak aap ki company invoices aur mutaliqa fehristein (jaise CSV ki shakal mein) export kar sakti hai. Account ya data hazf karwane ke liye {{email}} par rabta karein.",
        },
        {
          kind: "p",
          text: "Jo records Pakistani qanoon ke tahat aap ki company ko rakhne zaroori hain, un ki zimedari company par hi rehti hai. Hazf karne ka tareeqa janne ke liye Privacy Policy dekhein.",
        },
      ],
    },
    {
      title: "In Terms mein tabdeeliyan",
      blocks: [
        {
          kind: "p",
          text: "Hum yeh Terms update kar sakte hain. Oopar di gayi tareekh batati hai ke yeh aakhri baar kab badli. Us tareekh ke baad service ka istemal jari rakhna matlab hai ke aap updated Terms qabool karte hain.",
        },
      ],
    },
    {
      title: "Qanooni daira-e-ikhtiyar aur rabta",
      blocks: [
        {
          kind: "p",
          text: "Yeh Terms Pakistan ke qawaneen ke tabe hain. Tanazaat Pakistan ki adaalaton ke daira-e-ikhtiyar mein aate hain. Rabta: {{email}}, {{phone}}.",
        },
      ],
    },
  ],
};
