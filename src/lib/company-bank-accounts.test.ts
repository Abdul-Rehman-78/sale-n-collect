import { describe, expect, it } from "vitest";
import {
  bankAccountPaymentMethod,
  formatPrimaryBankAccountAsText,
  moveCompanyBankAccount,
  parseLegacyBankDetailsText,
  sanitizeCompanyBankAccounts,
  validateCompanyBankAccounts,
} from "@/lib/company-bank-accounts";
import { paymentMethodLabel } from "@/lib/collections/payment-method";
import { companyBankTemplateValues } from "@/lib/whatsapp/inbox/bank-details";

describe("company bank accounts", () => {
  it("drops empty rows, trims fields, normalizes IBAN and caps at four", () => {
    const rows = sanitizeCompanyBankAccounts([
      { id: "a", bankName: "  MCB ", accountNumber: " 123 ", accountTitle: " Acme ", iban: " pk93 mcib 1621 " },
      { id: "empty", bankName: "", accountNumber: "", iban: "" },
      { id: "b", bankName: "Meezan", accountNumber: "9" },
      { id: "c", bankName: "EasyPaisa", accountNumber: "0300" },
      { id: "d", bankName: "JazzCash", iban: "PK00JAZZ0001" },
      { id: "e", bankName: "Extra", accountNumber: "5" },
    ]);
    expect(rows.map((r) => r.id)).toEqual(["a", "b", "c", "d"]);
    expect(rows[0]).toEqual({
      id: "a",
      bankName: "MCB",
      accountTitle: "Acme",
      accountNumber: "123",
      iban: "PK93MCIB1621",
    });
  });

  it("keeps partially filled rows on sanitize and validates bank name plus account number, IBAN, or title", () => {
    const partial = sanitizeCompanyBankAccounts([{ id: "a", bankName: "MCB", accountTitle: "", accountNumber: "", iban: "" }]);
    expect(partial).toHaveLength(1);
    expect(validateCompanyBankAccounts(partial)).toMatch(/account number, IBAN, or account title/i);

    expect(validateCompanyBankAccounts([{ id: "a", bankName: "", accountTitle: "", accountNumber: "1", iban: "" }])).toMatch(/bank name/);
    expect(validateCompanyBankAccounts([{ id: "a", bankName: "X", accountTitle: "", accountNumber: "1", iban: "" }])).toBeNull();
    expect(validateCompanyBankAccounts([{ id: "a", bankName: "X", accountTitle: "", accountNumber: "", iban: "PK00X123" }])).toBeNull();
    expect(validateCompanyBankAccounts([{ id: "a", bankName: "Meezan Bank", accountTitle: "Muhammad Aslam Bhatti", accountNumber: "", iban: "" }])).toBeNull();
  });

  it("reorders priority up and down without mutating the source list", () => {
    const base = sanitizeCompanyBankAccounts([
      { id: "1", bankName: "One", accountNumber: "1" },
      { id: "2", bankName: "Two", accountNumber: "2" },
      { id: "3", bankName: "Three", accountNumber: "3" },
    ]);
    const movedUp = moveCompanyBankAccount(base, 2, "up");
    expect(movedUp.map((r) => r.id)).toEqual(["1", "3", "2"]);
    expect(base.map((r) => r.id)).toEqual(["1", "2", "3"]);

    const movedDown = moveCompanyBankAccount(base, 0, "down");
    expect(movedDown.map((r) => r.id)).toEqual(["2", "1", "3"]);

    expect(moveCompanyBankAccount(base, 0, "up").map((r) => r.id)).toEqual(["1", "2", "3"]);
    expect(moveCompanyBankAccount(base, 2, "down").map((r) => r.id)).toEqual(["1", "2", "3"]);
  });

  it("stores a readable payment method that round-trips through the label", () => {
    const method = bankAccountPaymentMethod({
      id: "a",
      bankName: "MCB Islamic Bank Limited",
      accountTitle: "",
      accountNumber: "1621004869100001",
      iban: "",
    });
    expect(paymentMethodLabel(method)).toBe("MCB Islamic Bank Limited · 1621004869100001");

    const ibanOnly = bankAccountPaymentMethod({
      id: "b",
      bankName: "Meezan Bank",
      accountTitle: "",
      accountNumber: "",
      iban: "PK00MEZN0000000000000001",
    });
    expect(paymentMethodLabel(ibanOnly)).toBe("Meezan Bank · PK00MEZN0000000000000001");

    const titleOnly = bankAccountPaymentMethod({
      id: "c",
      bankName: "Meezan Bank",
      accountTitle: "Muhammad Aslam Bhatti",
      accountNumber: "",
      iban: "",
    });
    expect(paymentMethodLabel(titleOnly)).toBe("Meezan Bank · Muhammad Aslam Bhatti");
  });

  it("formats Priority #1 text compatible with WhatsApp templates and legacy parsing", () => {
    const text = formatPrimaryBankAccountAsText([
      {
        id: "p1",
        bankName: "MCB Islamic Bank Limited",
        accountTitle: "Muhammad Aslam Bhatti & Company",
        accountNumber: "1621004869100001",
        iban: "PK93MCIB1621004869100001",
      },
      {
        id: "p2",
        bankName: "Meezan Bank",
        accountTitle: "",
        accountNumber: "999",
        iban: "",
      },
    ]);
    expect(companyBankTemplateValues(text)).toEqual({
      bank_name: "MCB Islamic Bank Limited",
      account_title: "Muhammad Aslam Bhatti & Company",
      account_number: "1621004869100001",
      iban_number: "PK93MCIB1621004869100001",
    });

    const parsed = parseLegacyBankDetailsText(text);
    expect(parsed).toEqual([
      {
        id: "legacy-primary",
        bankName: "MCB Islamic Bank Limited",
        accountTitle: "Muhammad Aslam Bhatti & Company",
        accountNumber: "1621004869100001",
        iban: "PK93MCIB1621004869100001",
      },
    ]);

    expect(parseLegacyBankDetailsText("Pay at our Lahore office")).toEqual([]);
    expect(formatPrimaryBankAccountAsText([])).toBe("");
  });
});
