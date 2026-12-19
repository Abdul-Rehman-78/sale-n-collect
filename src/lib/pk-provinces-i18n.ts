import type { ErpDropdownOption } from "@/components/ui/dropdown-01";
import type { AppLocale } from "@/lib/i18n/locale";
import type { MessageKey } from "@/lib/i18n/message-keys";
import { PK_PROVINCES, type PkProvinceName } from "@/lib/pk-provinces";

const PK_PROVINCE_MESSAGE_KEY: Record<PkProvinceName, MessageKey> = {
  Punjab: "pkProvince.punjab",
  Sindh: "pkProvince.sindh",
  "Khyber Pakhtunkhwa": "pkProvince.khyberPakhtunkhwa",
  Balochistan: "pkProvince.balochistan",
  "Islamabad Capital Territory": "pkProvince.islamabadCapitalTerritory",
  "Gilgit-Baltistan": "pkProvince.gilgitBaltistan",
  "Azad Jammu and Kashmir": "pkProvince.azadJammuAndKashmir",
};

export function pkProvinceLocalizedName(
  englishName: string,
  locale: AppLocale,
  t: (key: MessageKey) => string
): string | undefined {
  if (locale === "en") return undefined;
  const key = PK_PROVINCE_MESSAGE_KEY[englishName as PkProvinceName];
  if (!key) return undefined;
  return t(key);
}

export function buildPkProvinceDropdownOptions(
  provinceNames: readonly string[],
  locale: AppLocale,
  t: (key: MessageKey) => string
): ErpDropdownOption[] {
  const selectLabel = t("pkProvince.select");
  return [
    { value: "", label: selectLabel },
    ...provinceNames.map((name) => {
      const endLabel = pkProvinceLocalizedName(name, locale, t);
      return {
        value: name,
        label: name,
        ...(endLabel ? { endLabel } : {}),
      };
    }),
  ];
}

export function buildPartyProvinceDropdownOptions(
  provinces: { code: string; name: string }[],
  locale: AppLocale,
  t: (key: MessageKey) => string
): ErpDropdownOption[] {
  const names =
    provinces.length > 0 ? provinces.map((p) => p.name) : [...PK_PROVINCES];
  return buildPkProvinceDropdownOptions(names, locale, t);
}
