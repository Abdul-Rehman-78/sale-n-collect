import type { Messages } from "@/lib/i18n/types";

/** Email control center copy for the Gmail OAuth workstream (Arabic-script Urdu). Keys mirror the -en module. */
export const EMAIL_CENTER_OAUTH_UR_AR: Messages = {
  "email.oauth.error.signed_out": "جی میل جوڑنے کے لیے سائن ان کریں۔",
  "email.oauth.error.not_permitted": "ای میل کی ترتیبات تبدیل کرنے کی اجازت نہیں ہے۔",
  "email.oauth.error.no_company": "جی میل جوڑنے سے پہلے کمپنی منتخب کریں۔",
  "email.oauth.error.gmail_disabled":
    "اس کمپنی کے لیے جی میل کنکشن بند ہے۔ پلیٹ فارم ایڈمنسٹریٹر سے فعال کروائیں۔",
  "email.oauth.error.invalid_connection": "نامعلوم جی میل کنکشن۔ ای میل کی ترتیبات سے دوبارہ شروع کریں۔",
  "email.oauth.error.config_missing":
    "اس سرور پر گوگل سائن ان ترتیب نہیں دیا گیا۔ ایڈمنسٹریٹر سے GOOGLE_OAUTH_CLIENT_ID، GOOGLE_OAUTH_CLIENT_SECRET اور NEXT_PUBLIC_APP_URL سیٹ کروائیں۔",
  "email.oauth.error.encryption_missing":
    "اس سرور پر ٹوکن انکرپشن ترتیب نہیں دی گئی۔ ایڈمنسٹریٹر سے LLM_SECRETS_ENCRYPTION_KEY سیٹ کروائیں۔",
  "email.oauth.error.google_error": "گوگل نے کنکشن مکمل نہیں کیا۔ شاید آپ نے اسے منسوخ کر دیا۔ دوبارہ کوشش کریں۔",
  "email.oauth.error.state_invalid": "یہ سائن ان درخواست میل نہیں کھاتی۔ ای میل کی ترتیبات سے دوبارہ شروع کریں۔",
  "email.oauth.error.state_expired":
    "یہ سائن ان درخواست 10 منٹ بعد ختم ہو گئی۔ ای میل کی ترتیبات سے دوبارہ شروع کریں۔",
  "email.oauth.error.no_refresh_token":
    "گوگل نے آف لائن رسائی نہیں دی۔ دوبارہ جوڑیں اور رضامندی کی اسکرین پر تمام اجازتیں دیں۔",
  "email.oauth.error.exchange_failed": "گوگل کے ساتھ سائن ان مکمل نہیں ہو سکا۔ دوبارہ کوشش کریں۔",
  "email.oauth.error.save_failed": "جی میل کنکشن محفوظ نہیں ہو سکا۔ دوبارہ کوشش کریں۔",
  "email.oauth.error.disconnect_failed": "جی میل منقطع نہیں ہو سکا۔ دوبارہ کوشش کریں۔",
  "email.oauth.success.connected": "جی میل جڑ گیا۔",
  "email.oauth.success.disconnected": "جی میل منقطع ہو گیا۔",
  "email.oauth.backToSettings": "ای میل کی ترتیبات پر واپس جائیں",
};
