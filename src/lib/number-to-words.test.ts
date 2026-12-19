import { describe, expect, it } from "vitest";
import { amountInWordsPkrForLocale, amountInWordsPkr, numberToWords } from "./number-to-words";
import { MAX_DOCUMENT_AMOUNT } from "./document-number-limits";

describe("amountInWordsPkrForLocale", () => {
  it("spells out English amounts with no digits", () => {
    expect(amountInWordsPkrForLocale(17_770_616, "en")).toBe(
      "One Crore Seventy Seven Lakh Seventy Thousand Six Hundred Sixteen Rupees",
    );
    expect(amountInWordsPkrForLocale(1475, "en")).toBe("One Thousand Four Hundred Seventy Five Rupees");
    expect(amountInWordsPkrForLocale(616, "en")).toBe("Six Hundred Sixteen Rupees");
  });

  it("appends spelled-out paisa instead of a bare remainder", () => {
    expect(amountInWordsPkrForLocale(2_491_878.77, "en")).toBe(
      "Twenty Four Lakh Ninety One Thousand Eight Hundred Seventy Eight Rupees and Seventy Seven Paisa",
    );
  });

  it("matches the printed English amount in words", () => {
    expect(amountInWordsPkrForLocale(2_491_878.77, "en")).toBe(amountInWordsPkr(2_491_878.77));
  });

  it("spells out Roman Urdu with lakh, crore and hazar", () => {
    expect(amountInWordsPkrForLocale(1475, "ur")).toBe("ek hazar chaar sau pachhattar rupay");
    expect(amountInWordsPkrForLocale(177_000, "ur")).toBe("ek lakh satattar hazar rupay");
    expect(amountInWordsPkrForLocale(17_770_616, "ur")).toBe(
      "ek crore satattar lakh sattar hazar chhah sau solah rupay",
    );
    expect(amountInWordsPkrForLocale(2_491_878.77, "ur")).toBe(
      "chaubees lakh ikyaanway hazar aath sau athhattar rupay aur satattar paise",
    );
  });

  it("uses the singular rupee word for one rupee", () => {
    expect(amountInWordsPkrForLocale(1, "ur")).toBe("ek rupaya");
    expect(amountInWordsPkrForLocale(1, "ur-ar")).toBe("ایک روپیہ");
  });

  it("spells out Arabic-script Urdu in Urdu script", () => {
    expect(amountInWordsPkrForLocale(1475, "ur-ar")).toBe("ایک ہزار چار سو پچھتر روپے");
    expect(amountInWordsPkrForLocale(177_000, "ur-ar")).toBe("ایک لاکھ ستتر ہزار روپے");
    expect(amountInWordsPkrForLocale(17_770_616, "ur-ar")).toBe(
      "ایک کروڑ ستتر لاکھ ستر ہزار چھ سو سولہ روپے",
    );
    expect(amountInWordsPkrForLocale(2_491_878.77, "ur-ar")).toBe(
      "چوبیس لاکھ اکانوے ہزار آٹھ سو اٹھہتر روپے اور ستتر پیسے",
    );
    expect(amountInWordsPkrForLocale(24_918_787, "ur-ar")).toBe(
      "دو کروڑ انچاس لاکھ اٹھارہ ہزار سات سو ستاسی روپے",
    );
  });

  it("writes zero in Urdu", () => {
    expect(amountInWordsPkrForLocale(0, "ur-ar")).toBe("صفر روپے");
    expect(amountInWordsPkrForLocale(0, "ur")).toBe("sifar rupay");
  });

  it("writes Urdu without Western digits", () => {
    for (const locale of ["ur", "ur-ar"] as const) {
      expect(amountInWordsPkrForLocale(MAX_DOCUMENT_AMOUNT, locale)).not.toMatch(/\d/);
      expect(amountInWordsPkrForLocale(2_491_878.77, locale)).not.toMatch(/\d/);
    }
  });

  it("formats amounts close to the supported maximum without scientific notation", () => {
    expect(amountInWordsPkrForLocale(MAX_DOCUMENT_AMOUNT, "en")).toBe(
      "Nine Kharab Ninety Nine Arab Ninety Nine Crore Ninety Nine Lakh Ninety Nine Thousand Nine Hundred Ninety Nine Rupees and Ninety Nine Paisa",
    );
    expect(amountInWordsPkrForLocale(MAX_DOCUMENT_AMOUNT, "ur-ar")).toContain("نو کھرب");
    expect(numberToWords(999_999_999_999)).toBe(
      "Nine Kharab Ninety Nine Arab Ninety Nine Crore Ninety Nine Lakh Ninety Nine Thousand Nine Hundred Ninety Nine",
    );
    expect(amountInWordsPkr(MAX_DOCUMENT_AMOUNT)).toContain("Nine Kharab");
  });

  it("omits words for legacy values above the supported range", () => {
    const legacyAmount = 1.83372e21;
    expect(amountInWordsPkrForLocale(legacyAmount, "en")).toBe("");
    expect(amountInWordsPkrForLocale(legacyAmount, "ur-ar")).toBe("");
    expect(amountInWordsPkr(legacyAmount)).toBe("");
    expect(numberToWords(legacyAmount)).toBe("");
  });
});
