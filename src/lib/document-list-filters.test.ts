import { describe, expect, it } from "vitest";
import type { DocumentListRow } from "@/actions/documents";
import {
  dedupeDocumentsByNumber,
  documentListRowMatchesQuery,
  filterDocumentListRows,
  isWithinDays,
} from "./document-list-filters";
import { createTranslator } from "@/lib/i18n/translate";

const t = createTranslator("en");
const urT = createTranslator("ur");

function row(partial: Partial<DocumentListRow> & Pick<DocumentListRow, "id" | "number">): DocumentListRow {
  return {
    date: "2026-01-15",
    status: "posted",
    fbrStatus: "pending",
    grandTotal: 1000,
    cancelled: false,
    partyName: "Acme",
    ...partial,
  };
}

describe("document-list-filters", () => {
  const baseRows: DocumentListRow[] = [
    row({ id: "1", number: "SI-0001", partyName: "Alpha Traders", status: "posted", fbrStatus: "fiscalized" }),
    row({ id: "2", number: "SI-0002", partyName: "Beta Corp", status: "draft", fbrStatus: "pending" }),
    row({
      id: "3",
      number: "SI-0003",
      partyName: "Gamma",
      status: "cancelled",
      cancelled: true,
      fbrStatus: "cancelled",
    }),
    row({ id: "4", number: "SI-0004", partyName: "Delta", status: "posted", fbrStatus: "failed", date: "2020-01-01" }),
  ];

  it("search matches only visible fields and ignores hidden line text", () => {
    const quotationRows = [
      row({ id: "qt-13", number: "QT-0013", partyName: "Korangi Industries Faisalabad" }),
      {
        ...row({ id: "qt-5", number: "QT-0005", partyName: "Ravi Distributors Peshawar" }),
        lineSearchText: "legacy item code 0013",
      },
    ];
    const filtered = filterDocumentListRows(
      quotationRows,
      { query: " 0013 ", status: "all", fbr: "all", date: "all" },
      { fiscalize: false, t },
    );
    expect(filtered.map((r) => r.number)).toEqual(["QT-0013"]);
  });

  it("matches displayed party, date, status, total, and FBR text", () => {
    const testRow = row({
      id: "search-fields",
      number: "SI-0100",
      partyName: "Beta Corp",
      date: "2026-01-15",
      status: "posted",
      fbrStatus: "failed",
      grandTotal: 1000,
    });
    expect(documentListRowMatchesQuery(testRow, "BETA CORP", { fiscalize: true, t })).toBe(true);
    expect(documentListRowMatchesQuery(testRow, "15 Jan", { fiscalize: true, t })).toBe(true);
    expect(documentListRowMatchesQuery(testRow, "Posted", { fiscalize: true, t })).toBe(true);
    expect(documentListRowMatchesQuery(testRow, "Rs 1,000", { fiscalize: true, t })).toBe(true);
    expect(documentListRowMatchesQuery(testRow, "Failed", { fiscalize: true, t })).toBe(true);
    expect(documentListRowMatchesQuery(testRow, "failed", { fiscalize: false, t })).toBe(false);
  });

  it("matches localized status text and does not join separate columns", () => {
    const testRow = row({ id: "localized", number: "SI-0001", partyName: "Alpha", status: "posted" });
    expect(documentListRowMatchesQuery(testRow, urT("common.posted"), { fiscalize: false, t: urT })).toBe(true);
    expect(documentListRowMatchesQuery(testRow, "si-0001 alpha", { fiscalize: false, t })).toBe(false);
    expect(documentListRowMatchesQuery(testRow, "  ", { fiscalize: false, t })).toBe(true);
  });

  it("status cancelled uses cancelled flag mapping", () => {
    const filtered = filterDocumentListRows(
      baseRows,
      { query: "", status: "cancelled", fbr: "all", date: "all" },
      { fiscalize: true, t },
    );
    expect(filtered.map((r) => r.number)).toEqual(["SI-0003"]);
  });

  it("FBR pending excludes fiscalized, failed, and cancelled", () => {
    const filtered = filterDocumentListRows(
      baseRows,
      { query: "", status: "all", fbr: "pending", date: "all" },
      { fiscalize: true, t },
    );
    expect(filtered.map((r) => r.number)).toEqual(["SI-0002"]);
  });

  it("date window uses noon-local comparison", () => {
    const now = new Date("2026-01-20T10:00:00");
    const recent = row({ id: "5", number: "SI-0005", date: "2026-01-18" });
    const stale = row({ id: "6", number: "SI-0006", date: "2020-01-01" });
    const filtered = filterDocumentListRows(
      [recent, stale],
      { query: "", status: "all", fbr: "all", date: "7" },
      { fiscalize: false, t, now },
    );
    expect(filtered.map((r) => r.number)).toEqual(["SI-0005"]);
    expect(isWithinDays("2026-01-18", 7, now)).toBe(true);
    expect(isWithinDays("2020-01-01", 7, now)).toBe(false);
  });

  it("dedupes by document number keeping newest createdAt", () => {
    const docs = [
      { id: "a", number: "SI-1", createdAt: "2026-02-01T00:00:00Z" },
      { id: "b", number: "SI-1", createdAt: "2026-01-01T00:00:00Z" },
      { id: "c", number: "SI-2", createdAt: "2026-01-15T00:00:00Z" },
    ];
    expect(dedupeDocumentsByNumber(docs).map((d) => d.id)).toEqual(["a", "c"]);
  });
});
