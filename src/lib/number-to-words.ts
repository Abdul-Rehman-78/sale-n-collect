import type { AppLocale } from "@/lib/i18n/locale";
import { MAX_DOCUMENT_AMOUNT } from "@/lib/document-number-limits";

const ones = [
  "",
  "One",
  "Two",
  "Three",
  "Four",
  "Five",
  "Six",
  "Seven",
  "Eight",
  "Nine",
  "Ten",
  "Eleven",
  "Twelve",
  "Thirteen",
  "Fourteen",
  "Fifteen",
  "Sixteen",
  "Seventeen",
  "Eighteen",
  "Nineteen",
];
const tens = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];

function chunkToWords(n: number): string {
  if (n < 20) return ones[n];
  if (n < 100) return `${tens[Math.floor(n / 10)]}${n % 10 ? ` ${ones[n % 10]}` : ""}`.trim();
  if (n < 1000) {
    return `${ones[Math.floor(n / 100)]} Hundred${n % 100 ? ` ${chunkToWords(n % 100)}` : ""}`.trim();
  }
  return "";
}

export function numberToWords(n: number): string {
  if (!Number.isFinite(n) || n < 0 || n > MAX_DOCUMENT_AMOUNT) return "";
  if (n === 0) return "Zero";

  const parts: string[] = [];
  let remainder = Math.floor(n);
  for (const [scale, label] of [
    [100_000_000_000, "Kharab"],
    [1_000_000_000, "Arab"],
    [10_000_000, "Crore"],
    [100_000, "Lakh"],
    [1_000, "Thousand"],
  ] as const) {
    const group = Math.floor(remainder / scale);
    if (group > 0) parts.push(`${chunkToWords(group)} ${label}`);
    remainder %= scale;
  }
  if (remainder > 0) parts.push(chunkToWords(remainder));

  return parts.join(" ");
}

export function amountInWordsPkr(amount: number): string {
  if (!Number.isFinite(amount) || amount < 0 || amount > MAX_DOCUMENT_AMOUNT) return "";
  const totalPaisa = Math.round(amount * 100);
  const rupees = Math.floor(totalPaisa / 100);
  const paise = totalPaisa % 100;
  let words = `${numberToWords(rupees)} Rupee${rupees === 1 ? "" : "s"}`;
  if (paise > 0) words += ` and ${numberToWords(paise)} Paisa`;
  return words;
}

type UrduLocale = "ur" | "ur-ar";

/** Urdu number words 1–99, index = value (index 0 unused). Two-word stems are single words in Urdu. */
const URDU_WORDS_AR = [
  "",
  ..."ایک دو تین چار پانچ چھ سات آٹھ نو دس گیارہ بارہ تیرہ چودہ پندرہ سولہ سترہ اٹھارہ انیس بیس اکیس بائیس تئیس چوبیس پچیس چھبیس ستائیس اٹھائیس انتیس تیس اکتیس بتیس تینتیس چونتیس پینتیس چھتیس سینتیس اڑتیس انتالیس چالیس اکتالیس بیالیس تینتالیس چوالیس پینتالیس چھیالیس سینتالیس اڑتالیس انچاس پچاس اکاون باون ترپن چون پچپن چھپن ستاون اٹھاون انسٹھ ساٹھ اکسٹھ باسٹھ تریسٹھ چونسٹھ پینسٹھ چھیاسٹھ سڑسٹھ اڑسٹھ انہتر ستر اکہتر بہتر تہتر چوہتر پچھتر چھہتر ستتر اٹھہتر اناسی اسی اکیاسی بیاسی تراسی چوراسی پچاسی چھیاسی ستاسی اٹھاسی نواسی نوے اکانوے بانوے ترانوے چورانوے پچانوے چھیانوے ستانوے اٹھانوے ننانوے".split(" "),
];

const URDU_WORDS_ROMAN = [
  "",
  ..."ek do teen chaar paanch chhah saat aath nau das gyarah barah terah chaudah pandrah solah satrah atharah unnees bees ikkees baees teyees chaubees pachchees chhabbees sattaaees atthaaees untees tees iktees battees taintees chautees paintees chhattees saintees adtees untaalees chaalees iktaalees bayaalees taintaalees chavaalees paintaalees chhiyaalees saintaalees adtaalees unchaas pachaas ikyaavan baavan tirpan chavan pachpan chhappan sattaavan atthaavan unsath saath iksath basath tirsath chausath painsath chhiyasath sarsath arsath unhattar sattar ikhattar bahattar tihattar chauhattar pachhattar chhiyahattar satattar athhattar unaasi assi ikyaasi bayaasi tiraasi chauraasi pachaasi chhiyaasi sataasi athaasi nawaasi nawwe ikyaanway baanway tiranway chauraanway pachaanway chhiyaanway sataanway athaanway nanaanway".split(" "),
];

const URDU_LABELS: Record<
  UrduLocale,
  {
    sau: string;
    thousand: string;
    lakh: string;
    crore: string;
    arab: string;
    kharab: string;
    zero: string;
    rupee: string;
    rupees: string;
    and: string;
    paisa: string;
  }
> = {
  "ur-ar": {
    sau: "سو",
    thousand: "ہزار",
    lakh: "لاکھ",
    crore: "کروڑ",
    arab: "ارب",
    kharab: "کھرب",
    zero: "صفر",
    rupee: "روپیہ",
    rupees: "روپے",
    and: "اور",
    paisa: "پیسے",
  },
  ur: {
    sau: "sau",
    thousand: "hazar",
    lakh: "lakh",
    crore: "crore",
    arab: "arab",
    kharab: "kharab",
    zero: "sifar",
    rupee: "rupaya",
    rupees: "rupay",
    and: "aur",
    paisa: "paise",
  },
};

/** Urdu words for 1–999 (e.g. 878 → "aath sau athhattar"). */
function urduChunk(n: number, locale: UrduLocale): string {
  const words = locale === "ur-ar" ? URDU_WORDS_AR : URDU_WORDS_ROMAN;
  const hundreds = Math.floor(n / 100);
  const rest = n % 100;
  const parts: string[] = [];
  if (hundreds) parts.push(`${words[hundreds]} ${URDU_LABELS[locale].sau}`);
  if (rest) parts.push(words[rest]);
  return parts.join(" ");
}

/** Spelled-out Urdu integer, using the Pakistani scales (hazar, lakh, crore, arab, kharab). */
function numberToWordsUrdu(n: number, locale: UrduLocale): string {
  if (!Number.isFinite(n) || n < 0 || n > MAX_DOCUMENT_AMOUNT) return "";
  const labels = URDU_LABELS[locale];
  if (n === 0) return labels.zero;

  const parts: string[] = [];
  let remainder = Math.floor(n);
  for (const [scale, label] of [
    [100_000_000_000, labels.kharab],
    [1_000_000_000, labels.arab],
    [10_000_000, labels.crore],
    [100_000, labels.lakh],
    [1_000, labels.thousand],
  ] as const) {
    const group = Math.floor(remainder / scale);
    if (group > 0) parts.push(`${urduChunk(group, locale)} ${label}`);
    remainder %= scale;
  }
  if (remainder > 0) parts.push(urduChunk(remainder, locale));

  return parts.join(" ");
}

function amountInWordsUrduPkr(amount: number, locale: UrduLocale): string {
  const labels = URDU_LABELS[locale];
  const totalPaisa = Math.round(amount * 100);
  const rupees = Math.floor(totalPaisa / 100);
  const paise = totalPaisa % 100;
  let words = `${numberToWordsUrdu(rupees, locale)} ${rupees === 1 ? labels.rupee : labels.rupees}`;
  if (paise > 0) words += ` ${labels.and} ${numberToWordsUrdu(paise, locale)} ${labels.paisa}`;
  return words;
}

/**
 * PKR amount in words for on-screen totals and printed amount-in-words lines.
 * Every locale is fully spelled out: English uses "Lakh / Crore" words, Roman Urdu
 * uses "lakh / crore / hazar" and Arabic-script Urdu uses the same scales in Urdu script.
 */
export function amountInWordsPkrForLocale(amount: number, locale: AppLocale = "en"): string {
  if (!Number.isFinite(amount) || amount < 0 || amount > MAX_DOCUMENT_AMOUNT) return "";
  if (locale === "ur-ar" || locale === "ur") return amountInWordsUrduPkr(amount, locale);
  return amountInWordsPkr(amount);
}
