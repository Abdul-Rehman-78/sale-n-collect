import type { AppLocale } from "@/lib/i18n/locale";
import type { AuthFlowMessages } from "@/lib/i18n/auth-flow-messages-en";
import { AUTH_FLOW_MESSAGES_EN } from "@/lib/i18n/auth-flow-messages-en";
import { AUTH_FLOW_MESSAGES_UR } from "@/lib/i18n/auth-flow-messages-ur";
import { AUTH_FLOW_MESSAGES_UR_AR } from "@/lib/i18n/auth-flow-messages-ur-ar";

export const AUTH_FLOW_MESSAGES: Record<AppLocale, AuthFlowMessages> = {
  en: AUTH_FLOW_MESSAGES_EN,
  ur: AUTH_FLOW_MESSAGES_UR,
  "ur-ar": AUTH_FLOW_MESSAGES_UR_AR,
};

export function getAuthFlowMessages(locale: AppLocale): AuthFlowMessages {
  return AUTH_FLOW_MESSAGES[locale] ?? AUTH_FLOW_MESSAGES_EN;
}

/** Replaces `{name}` placeholders. Unknown placeholders stay as written. */
export function formatAuthCopy(template: string, vars?: Record<string, string | number>): string {
  if (!vars) return template;
  return template.replace(/\{(\w+)\}/g, (match, key: string) =>
    vars[key] === undefined ? match : String(vars[key]),
  );
}

/**
 * Server actions return English messages. Known ones are translated here so the
 * sign-in flow reads in the selected language; anything unknown is shown as returned.
 */
const SERVER_MESSAGE_TRANSLATIONS: Record<string, { ur: string; "ur-ar": string }> = {
  "Invalid email or password.": {
    ur: "Email ya password ghalat hai.",
    "ur-ar": "ای میل یا پاس ورڈ غلط ہے۔",
  },
  "If you have not set a password yet, use Verification code first.": {
    ur: "Agar aap ne abhi tak password set nahi kiya to pehle code se sign in karein.",
    "ur-ar": "اگر آپ نے ابھی تک پاس ورڈ مقرر نہیں کیا تو پہلے کوڈ سے سائن ان کریں۔",
  },
  "Password is required": {
    ur: "Password zaroori hai",
    "ur-ar": "پاس ورڈ ضروری ہے",
  },
  "Bot verification failed. Please try again.": {
    ur: "Bot verification nakam hui. Dobara koshish karein.",
    "ur-ar": "بوٹ تصدیق ناکام ہوئی۔ دوبارہ کوشش کریں۔",
  },
  "Too many failed attempts. Try again later.": {
    ur: "Bohat si nakam koshishein ho chuki hain. Thori dair baad dobara koshish karein.",
    "ur-ar": "بہت سی ناکام کوششیں ہو چکی ہیں۔ تھوڑی دیر بعد دوبارہ کوشش کریں۔",
  },
  "This company account is deactivated. Contact the platform team.": {
    ur: "Is company ka account band hai. Platform team se rabta karein.",
    "ur-ar": "اس کمپنی کا اکاؤنٹ بند ہے۔ پلیٹ فارم ٹیم سے رابطہ کریں۔",
  },
  "Unable to sign in right now. Please try again.": {
    ur: "Abhi sign in nahi ho saka. Dobara koshish karein.",
    "ur-ar": "ابھی سائن ان نہیں ہو سکا۔ دوبارہ کوشش کریں۔",
  },
  "Please wait before requesting another code.": {
    ur: "Naya code mangne se pehle thori dair intezar karein.",
    "ur-ar": "نیا کوڈ مانگنے سے پہلے تھوڑی دیر انتظار کریں۔",
  },
  "Unable to send the code right now. Please try again.": {
    ur: "Abhi code nahi bheja ja saka. Dobara koshish karein.",
    "ur-ar": "ابھی کوڈ نہیں بھیجا جا سکا۔ دوبارہ کوشش کریں۔",
  },
  "Unable to send the code.": {
    ur: "Code nahi bheja ja saka.",
    "ur-ar": "کوڈ نہیں بھیجا جا سکا۔",
  },
  "If this email or number is registered, you will receive a code shortly.": {
    ur: "Agar yeh email ya number register hai to aap ko jald code mil jaega.",
    "ur-ar": "اگر یہ ای میل یا نمبر رجسٹرڈ ہے تو آپ کو جلد کوڈ موصول ہو جائے گا۔",
  },
  "Invalid or expired code. Request a fresh code and try again.": {
    ur: "Code ghalat ya expire ho chuka hai. Naya code mangein aur dobara koshish karein.",
    "ur-ar": "کوڈ غلط یا ختم ہو چکا ہے۔ نیا کوڈ مانگیں اور دوبارہ کوشش کریں۔",
  },
  "This number is not linked for sign-in. Sign in with email, then link WhatsApp in profile settings.": {
    ur: "Yeh number sign-in ke liye linked nahi hai. Email se sign in karein, phir profile settings mein WhatsApp link karein.",
    "ur-ar": "یہ نمبر سائن ان کے لیے منسلک نہیں ہے۔ ای میل سے سائن ان کریں، پھر پروفائل سیٹنگز میں WhatsApp منسلک کریں۔",
  },
  "Your name is required.": {
    ur: "Naam zaroori hai.",
    "ur-ar": "نام ضروری ہے۔",
  },
  "Password does not meet requirements.": {
    ur: "Password shartein poori nahi karta.",
    "ur-ar": "پاس ورڈ کی شرائط پوری نہیں ہوتیں۔",
  },
  "Passwords do not match.": {
    ur: "Password mail nahi khate.",
    "ur-ar": "پاس ورڈ آپس میں نہیں ملتے۔",
  },
  "Unable to accept invitation.": {
    ur: "Invitation qabool nahi ho saki.",
    "ur-ar": "دعوت نامہ قبول نہیں ہو سکا۔",
  },
  "Invitation not found.": {
    ur: "Invitation nahi mila.",
    "ur-ar": "دعوت نامہ نہیں ملا۔",
  },
  "This invitation was already accepted.": {
    ur: "Yeh invitation pehle hi qabool ho chuki hai.",
    "ur-ar": "یہ دعوت نامہ پہلے ہی قبول ہو چکا ہے۔",
  },
  "New password must be at least 8 characters and include a letter and a number.": {
    ur: "Naya password kam az kam 8 harf ka ho aur us mein aik harf aur aik number ho.",
    "ur-ar": "نیا پاس ورڈ کم از کم 8 حروف کا ہو اور اس میں ایک حرف اور ایک ہندسہ ہو۔",
  },
  "Password must be at least 8 characters": {
    ur: "Password kam az kam 8 harf ka hona chahiye",
    "ur-ar": "پاس ورڈ کم از کم 8 حروف کا ہونا چاہیے",
  },
  "Password must include a letter": {
    ur: "Password mein aik harf hona chahiye",
    "ur-ar": "پاس ورڈ میں ایک حرف ہونا چاہیے",
  },
  "Password must include a number": {
    ur: "Password mein aik number hona chahiye",
    "ur-ar": "پاس ورڈ میں ایک ہندسہ ہونا چاہیے",
  },
  "This invitation link is not valid. Check the link or ask for a new one.": {
    ur: "Yeh invitation link valid nahi hai. Link check karein ya naya link mangein.",
    "ur-ar": "یہ دعوت نامے کا لنک درست نہیں ہے۔ لنک چیک کریں یا نیا لنک مانگیں۔",
  },
  "This invitation was revoked. Ask your company admin for a new link.": {
    ur: "Yeh invitation mansookh ho chuka hai. Company admin se naya link mangein.",
    "ur-ar": "یہ دعوت نامہ منسوخ ہو چکا ہے۔ کمپنی کے ایڈمن سے نیا لنک مانگیں۔",
  },
  "This invitation has already been used. Sign in instead.": {
    ur: "Yeh invitation pehle hi istemal ho chuka hai. Iski bajaye sign in karein.",
    "ur-ar": "یہ دعوت نامہ پہلے ہی استعمال ہو چکا ہے۔ اس کے بجائے سائن ان کریں۔",
  },
  "This invitation has expired. Ask your company admin for a new link.": {
    ur: "Yeh invitation expire ho chuka hai. Company admin se naya link mangein.",
    "ur-ar": "یہ دعوت نامہ ختم ہو چکا ہے۔ کمپنی کے ایڈمن سے نیا لنک مانگیں۔",
  },
  "This company is not active. Contact Amekit Sales and Collect support.": {
    ur: "Yeh company active nahi hai. Amekit Sales and Collect support se rabta karein.",
    "ur-ar": "یہ کمپنی فعال نہیں ہے۔ Amekit Sales and Collect سپورٹ سے رابطہ کریں۔",
  },
};

/** Returns the message in `locale` when it is a known English server message; otherwise the message unchanged. */
export function translateAuthServerMessage(locale: AppLocale, message: string): string {
  if (locale === "en") return message;
  const entry = SERVER_MESSAGE_TRANSLATIONS[message];
  if (!entry) return message;
  return locale === "ur-ar" ? entry["ur-ar"] : entry.ur;
}
