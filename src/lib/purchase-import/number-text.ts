const ARABIC_INDIC = "٠١٢٣٤٥٦٧٨٩";
const EXTENDED_ARABIC = "۰۱۲۳۴۵۶۷۸۹";

/** Map Arabic-Indic and Eastern Arabic digits to Western 0-9. Other characters stay. */
export function normalizeImportNumberText(value: string) {
  return value.replace(/[٠-٩۰-۹]/g, (digit) => {
    const arabic = ARABIC_INDIC.indexOf(digit);
    if (arabic >= 0) return String(arabic);
    return String(EXTENDED_ARABIC.indexOf(digit));
  });
}
