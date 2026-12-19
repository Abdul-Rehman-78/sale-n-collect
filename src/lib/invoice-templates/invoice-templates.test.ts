import { describe, expect, it } from "vitest";
import { addDaysIso, isIsoDate, resolveInputStates, type InvoiceTemplateManifest } from "@/lib/invoice-templates/fields";
import { renderTemplate, escapeHtml, templateVariablePaths } from "@/lib/invoice-templates/render";

const manifest: InvoiceTemplateManifest = {
  key: "test",
  label: "Test",
  inputs: [
    { key: "doc.dueDate", label: "Due", control: "date", required: true, section: "bill", auto: { from: "doc.date", addDays: 11, companySetting: "dueDays" } },
    { key: "buyer.tariffCategory", label: "Tariff", control: "text", required: false, section: "buyer", auto: { from: "party.tariffCategory" } },
    { key: "meter.number", label: "Meter", control: "text", required: true, section: "meter" },
  ],
};

describe("date helpers", () => {
  it("adds days to an ISO date across month boundaries", () => {
    expect(addDaysIso("2026-11-01", 11)).toBe("2026-11-12");
    expect(addDaysIso("2026-10-25", 11)).toBe("2026-11-05");
  });

  it("rejects malformed and impossible dates", () => {
    expect(isIsoDate("2026-02-30")).toBe(false);
    expect(isIsoDate("01-11-2026")).toBe(false);
    expect(isIsoDate("2026-11-01")).toBe(true);
  });
});

describe("generic input rules", () => {
  it("hides auto-filled inputs and uses the company due-day setting", () => {
    const states = resolveInputStates(manifest, {
      values: {},
      sources: { "doc.date": "2026-11-01", "party.tariffCategory": "Residential" },
      companySettings: { dueDays: 15 },
    });
    expect(states.find((s) => s.input.key === "doc.dueDate")?.hidden).toBe(true);
    expect(states.find((s) => s.input.key === "doc.dueDate")?.effectiveValue).toBe("2026-11-16");
    expect(states.find((s) => s.input.key === "buyer.tariffCategory")?.hidden).toBe(true);
  });

  it("keeps an auto-filled input visible once the user opens it", () => {
    const states = resolveInputStates(manifest, {
      values: {},
      sources: { "doc.date": "2026-11-01", "party.tariffCategory": "" },
      openedKeys: new Set(["doc.dueDate"]),
    });
    expect(states.find((s) => s.input.key === "doc.dueDate")?.hidden).toBe(false);
  });

  it("marks a required input missing when nothing supplies it", () => {
    const states = resolveInputStates(manifest, { values: {}, sources: {} });
    expect(states.find((s) => s.input.key === "meter.number")?.missing).toBe(true);
  });
});

describe("render", () => {
  it("escapes values by default and passes raw values through", () => {
    expect(renderTemplate("{{name}}", { name: "<b>A & B</b>" })).toBe("&lt;b&gt;A &amp; B&lt;/b&gt;");
    expect(renderTemplate("{{{html}}}", { html: "<i>ok</i>" })).toBe("<i>ok</i>");
  });

  it("repeats list sections with item scope and falls back to parent scope", () => {
    const out = renderTemplate("{{#lines}}{{description}} x {{qty}} in {{company}};{{/lines}}", {
      lines: [{ description: "Units", qty: "725" }],
      company: "Lake City",
    });
    expect(out).toBe("Units x 725 in Lake City;");
  });

  it("renders the current item for string lists with {{.}}", () => {
    expect(renderTemplate("{{#emails}}<span>{{.}}</span>{{/emails}}", { emails: ["a@x.pk", "b@x.pk"] })).toBe(
      "<span>a@x.pk</span><span>b@x.pk</span>",
    );
  });

  it("shows inverted sections only when empty or false", () => {
    const tpl = "{{^arrears}}none{{/arrears}}";
    expect(renderTemplate(tpl, { arrears: 0 })).toBe("none");
    expect(renderTemplate(tpl, { arrears: 5 })).toBe("");
    expect(renderTemplate(tpl, { arrears: "" })).toBe("none");
    expect(renderTemplate(tpl, { arrears: [] })).toBe("none");
  });

  it("rejects unclosed and mismatched sections", () => {
    expect(() => renderTemplate("{{#a}}x", {})).toThrow();
    expect(() => renderTemplate("{{#a}}x{{/b}}", {})).toThrow();
  });

  it("lists variable paths for manifest checks", () => {
    expect(templateVariablePaths("{{doc.number}} {{#lines}}{{qty}}{{/lines}}").sort()).toEqual(["doc.number", "lines", "qty"]);
  });

  it("escapes quotes and ampersands", () => {
    expect(escapeHtml(`"'&`)).toBe("&quot;&#39;&amp;");
  });
});
