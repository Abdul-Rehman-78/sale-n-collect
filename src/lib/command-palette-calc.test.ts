import { describe, expect, it } from "vitest";
import { evaluateCommandCalc } from "@/lib/command-palette-calc";

describe("evaluateCommandCalc", () => {
  it("computes arithmetic and Pakistani magnitude units safely", () => {
    expect(evaluateCommandCalc("1250 * 48")).toMatchObject({
      kind: "arithmetic",
      total: 60000,
      formattedTotal: "60,000",
    });
    expect(evaluateCommandCalc("(100 + 50) * 2")).toMatchObject({
      kind: "arithmetic",
      total: 300,
      formattedTotal: "300",
    });
    expect(evaluateCommandCalc("2.5 lakh")).toMatchObject({
      kind: "arithmetic",
      total: 250000,
      formattedTotal: "250,000",
      words: "Two Lakh Fifty Thousand Rupees",
    });
    expect(evaluateCommandCalc("1.2 crore")).toMatchObject({
      kind: "arithmetic",
      total: 12000000,
    });
    expect(evaluateCommandCalc("2.5 lakh + 18%")).toMatchObject({
      kind: "tax_add",
      baseAmount: 250000,
      taxRate: 18,
      taxAmount: 45000,
      total: 295000,
      formattedTotal: "295,000",
    });
  });

  it("computes FBR tax additions, tax-only, and ex-tax extraction", () => {
    expect(evaluateCommandCalc("150000 + 18%")).toMatchObject({
      kind: "tax_add",
      baseAmount: 150000,
      taxAmount: 27000,
      total: 177000,
      words: "One Lakh Seventy Seven Thousand Rupees",
    });
    expect(evaluateCommandCalc("150000 + gst")).toMatchObject({
      kind: "tax_add",
      taxRate: 18,
      total: 177000,
    });
    expect(evaluateCommandCalc("tax 100000")).toMatchObject({
      kind: "tax_add",
      taxRate: 18,
      total: 118000,
    });
    expect(evaluateCommandCalc("tax 100000 at 17%")).toMatchObject({
      kind: "tax_add",
      taxRate: 17,
      taxAmount: 17000,
      total: 117000,
    });
    expect(evaluateCommandCalc("150000 * 18%")).toMatchObject({
      kind: "tax_only",
      total: 27000,
    });
    expect(evaluateCommandCalc("18% of 150000")).toMatchObject({
      kind: "tax_only",
      total: 27000,
    });
    expect(evaluateCommandCalc("177000 / 1.18")).toMatchObject({
      kind: "tax_extract",
      baseAmount: 150000,
      taxAmount: 27000,
      total: 177000,
    });
    expect(evaluateCommandCalc("ex-tax 177000")).toMatchObject({
      kind: "tax_extract",
      baseAmount: 150000,
      taxAmount: 27000,
    });
    expect(evaluateCommandCalc("177000 - gst")).toMatchObject({
      kind: "tax_extract",
      baseAmount: 150000,
      taxAmount: 27000,
    });
  });

  it("rejects document codes, HS codes, NTNs, CNICs, dates, phones, bare numbers, and division by zero", () => {
    expect(evaluateCommandCalc("SI-0024")).toBeNull();
    expect(evaluateCommandCalc("1234567-8")).toBeNull();
    expect(evaluateCommandCalc("35202-1234567-1")).toBeNull();
    expect(evaluateCommandCalc("2026-11-24")).toBeNull();
    expect(evaluateCommandCalc("8504.40")).toBeNull();
    expect(evaluateCommandCalc("8504.4090")).toBeNull();
    expect(evaluateCommandCalc("03001234567")).toBeNull();
    expect(evaluateCommandCalc("0300-1234567")).toBeNull();
    expect(evaluateCommandCalc("+92300-1234567")).toBeNull();
    expect(evaluateCommandCalc("150000")).toBeNull();
    expect(evaluateCommandCalc("100 / 0")).toBeNull();
    expect(evaluateCommandCalc("acme trading")).toBeNull();
  });

  it("evaluates spaced subtraction, percentage discounts without tax mislabeling, and operator precedence", () => {
    expect(evaluateCommandCalc("1234567 - 8")).toMatchObject({
      kind: "arithmetic",
      total: 1234559,
    });

    const discount = evaluateCommandCalc("100000 - 10%");
    expect(discount).toMatchObject({
      kind: "arithmetic",
      total: 90000,
    });
    expect(discount?.taxRate).toBeUndefined();
    expect(discount?.taxAmount).toBeUndefined();
    expect(discount?.baseAmount).toBeUndefined();

    expect(evaluateCommandCalc("1000 + 1180 / 1.18")).toMatchObject({
      kind: "arithmetic",
      total: 2000,
    });
    expect(evaluateCommandCalc("(100000 + 77000) / 1.18")).toMatchObject({
      kind: "tax_extract",
      baseAmount: 150000,
      taxAmount: 27000,
      total: 177000,
    });
  });

  it("formats PKR words in Roman Urdu and Arabic-script Urdu", () => {
    expect(evaluateCommandCalc("150000 + 18%", "ur")?.words).toBe("ek lakh satattar hazar rupay");
    expect(evaluateCommandCalc("150000 + 18%", "ur-ar")?.words).toBe("ایک لاکھ ستتر ہزار روپے");
  });
});
