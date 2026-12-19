import type { AppLocale } from "@/lib/i18n/locale";
import { amountInWordsPkrForLocale } from "@/lib/number-to-words";

export type CommandCalcResult = {
  kind: "arithmetic" | "tax_add" | "tax_only" | "tax_extract";
  expression: string;
  total: number;
  formattedTotal: string;
  words: string;
  baseAmount?: number;
  formattedBase?: string;
  taxRate?: number;
  taxAmount?: number;
  formattedTax?: string;
  copyValue: string;
};

const DEFAULT_FBR_TAX_RATE = 18;
const MAX_CALC_VALUE = 1e13;

function formatPkrNumber(value: number): string {
  const rounded = Math.round(value * 100) / 100;
  return rounded.toLocaleString("en-PK", { maximumFractionDigits: 2 });
}

function normalizeMagnitudeUnits(input: string): { normalized: string; hasUnit: boolean } {
  let hasUnit = false;
  const normalized = input
    .replace(/(\d),(\d)/g, "$1$2")
    .replace(/(\d),(\d)/g, "$1$2")
    .replace(/×/g, "*")
    .replace(/÷/g, "/")
    .replace(/\b(\d+(?:\.\d+)?)\s*(crore|cr)\b/gi, (_, num: string) => {
      hasUnit = true;
      return String(Number(num) * 10_000_000);
    })
    .replace(/\b(\d+(?:\.\d+)?)\s*(lakh|lac)\b/gi, (_, num: string) => {
      hasUnit = true;
      return String(Number(num) * 100_000);
    })
    .replace(/\b(\d+(?:\.\d+)?)\s*k\b/gi, (_, num: string) => {
      hasUnit = true;
      return String(Number(num) * 1_000);
    });

  return { normalized, hasUnit };
}

type Token =
  | { type: "num"; value: number }
  | { type: "op"; value: "+" | "-" | "*" | "/" | "(" | ")" };

function tokenizeArithmetic(expr: string): Token[] | null {
  const tokens: Token[] = [];
  let i = 0;
  while (i < expr.length) {
    const ch = expr[i];
    if (ch === " " || ch === "\t") {
      i += 1;
      continue;
    }
    if (ch === "+" || ch === "-" || ch === "*" || ch === "/" || ch === "(" || ch === ")") {
      tokens.push({ type: "op", value: ch });
      i += 1;
      continue;
    }
    if ((ch >= "0" && ch <= "9") || ch === ".") {
      let end = i;
      let dots = 0;
      while (end < expr.length) {
        const c = expr[end];
        if (c >= "0" && c <= "9") {
          end += 1;
        } else if (c === ".") {
          dots += 1;
          if (dots > 1) return null;
          end += 1;
        } else {
          break;
        }
      }
      const rawNum = expr.slice(i, end);
      if (rawNum === ".") return null;
      const value = Number(rawNum);
      if (!Number.isFinite(value)) return null;
      tokens.push({ type: "num", value });
      i = end;
      continue;
    }
    return null;
  }
  return tokens;
}

/** Recursive-descent arithmetic evaluator (never uses eval or Function). */
function parseArithmetic(expr: string): number | null {
  const tokens = tokenizeArithmetic(expr);
  if (!tokens || tokens.length === 0) return null;

  let pos = 0;
  const peek = () => tokens[pos];
  const consume = () => {
    const t = tokens[pos];
    pos += 1;
    return t;
  };

  function parseExpression(): number | null {
    let left = parseTerm();
    if (left === null) return null;
    while (true) {
      const next = peek();
      if (!next || next.type !== "op" || (next.value !== "+" && next.value !== "-")) break;
      consume();
      const right = parseTerm();
      if (right === null) return null;
      left = next.value === "+" ? left + right : left - right;
    }
    return left;
  }

  function parseTerm(): number | null {
    let left = parseFactor();
    if (left === null) return null;
    while (true) {
      const next = peek();
      if (!next || next.type !== "op" || (next.value !== "*" && next.value !== "/")) break;
      consume();
      const right = parseFactor();
      if (right === null) return null;
      if (next.value === "/") {
        if (right === 0) return null;
        left = left / right;
      } else {
        left = left * right;
      }
    }
    return left;
  }

  function parseFactor(): number | null {
    const next = peek();
    if (!next) return null;
    if (next.type === "op" && (next.value === "+" || next.value === "-")) {
      consume();
      const inner = parseFactor();
      if (inner === null) return null;
      return next.value === "-" ? -inner : inner;
    }
    if (next.type === "op" && next.value === "(") {
      consume();
      const inside = parseExpression();
      if (inside === null) return null;
      const close = peek();
      if (!close || close.type !== "op" || close.value !== ")") return null;
      consume();
      return inside;
    }
    if (next.type === "num") {
      consume();
      return next.value;
    }
    return null;
  }

  const value = parseExpression();
  if (value === null || pos !== tokens.length || !Number.isFinite(value)) return null;
  return value;
}

function buildWords(amount: number, locale: AppLocale): string {
  if (!Number.isFinite(amount) || amount < 0) return "";
  return amountInWordsPkrForLocale(Math.round(amount * 100) / 100, locale);
}

function parseAmountTerm(expr: string): number | null {
  const trimmed = expr.trim();
  if (!trimmed) return null;
  return parseArithmetic(trimmed);
}

function isSingleFactorTerm(expr: string): boolean {
  const trimmed = expr.trim();
  if (!trimmed) return false;
  let depth = 0;
  for (let i = 0; i < trimmed.length; i++) {
    const ch = trimmed[i];
    if (ch === "(") depth += 1;
    else if (ch === ")") {
      depth -= 1;
      if (depth < 0) return false;
    } else if (depth === 0 && (ch === "+" || ch === "-")) {
      if (i === 0) continue;
      return false;
    }
  }
  return depth === 0;
}

function finalizeResult(
  kind: CommandCalcResult["kind"],
  expression: string,
  total: number,
  locale: AppLocale,
  extras?: { baseAmount?: number; taxRate?: number; taxAmount?: number },
): CommandCalcResult | null {
  if (!Number.isFinite(total) || Math.abs(total) > MAX_CALC_VALUE) return null;
  const roundedTotal = Math.round(total * 100) / 100;
  const roundedBase = extras?.baseAmount !== undefined ? Math.round(extras.baseAmount * 100) / 100 : undefined;
  const roundedTax = extras?.taxAmount !== undefined ? Math.round(extras.taxAmount * 100) / 100 : undefined;
  return {
    kind,
    expression,
    total: roundedTotal,
    formattedTotal: formatPkrNumber(roundedTotal),
    words: buildWords(roundedTotal, locale),
    ...(roundedBase !== undefined ? { baseAmount: roundedBase, formattedBase: formatPkrNumber(roundedBase) } : {}),
    ...(extras?.taxRate !== undefined ? { taxRate: extras.taxRate } : {}),
    ...(roundedTax !== undefined ? { taxAmount: roundedTax, formattedTax: formatPkrNumber(roundedTax) } : {}),
    copyValue: String(roundedTotal),
  };
}

/**
 * Evaluates arithmetic expressions and Pakistan FBR sales-tax shortcuts typed into Cmd+K.
 * Returns null for invoice numbers, HS codes, phone numbers, or non-math queries.
 */
export function evaluateCommandCalc(raw: string, locale: AppLocale = "en"): CommandCalcResult | null {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 64) return null;

  // Reject document refs (SI-0024), NTNs (1234567-8), CNICs (35202-1234567-1),
  // ISO dates (2026-11-24), phone numbers (0300-1234567, +92300-1234567), or HS codes (8504.4090).
  if (/^[a-z]{1,4}-\d+/i.test(trimmed)) return null;
  if (/^\d{7}-\d$/.test(trimmed)) return null;
  if (/^\d{5}-\d{7}-\d$/.test(trimmed)) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return null;
  if (/^(?:\+\d{1,3}-?\d{2,4}-?\d{6,8}|0\d{2,3}-?\d{6,8}|\d{3}-\d{6,8})$/.test(trimmed)) return null;
  if (/^\d{4}\.\d{2,4}$/.test(trimmed)) return null;

  const { normalized, hasUnit } = normalizeMagnitudeUnits(trimmed);
  const expr = normalized.trim();

  // 1. "ex-tax <amount> [at <rate>%]" or "extax <amount>" or "<amount> - gst" / "<amount> / 1.18"
  const exTaxPrefix = /^(?:ex-?tax|excl(?:ude)?\s*tax)\s+(.+?)(?:\s+(?:at|@)\s*(\d+(?:\.\d+)?)\s*%?)?$/i.exec(expr);
  if (exTaxPrefix) {
    const total = parseAmountTerm(exTaxPrefix[1]);
    const rate = exTaxPrefix[2] ? Number(exTaxPrefix[2]) : DEFAULT_FBR_TAX_RATE;
    if (total === null || total <= 0 || !Number.isFinite(rate) || rate < 0 || rate > 100) return null;
    const baseAmount = total / (1 + rate / 100);
    const taxAmount = total - baseAmount;
    return finalizeResult("tax_extract", trimmed, total, locale, { baseAmount, taxRate: rate, taxAmount });
  }

  const minusGst = /^(.+?)\s*-\s*(?:gst|st|tax)$/i.exec(expr);
  if (minusGst) {
    const total = parseAmountTerm(minusGst[1]);
    if (total === null || total <= 0) return null;
    const rate = DEFAULT_FBR_TAX_RATE;
    const baseAmount = total / (1 + rate / 100);
    const taxAmount = total - baseAmount;
    return finalizeResult("tax_extract", trimmed, total, locale, { baseAmount, taxRate: rate, taxAmount });
  }

  // 2. "tax <amount> [at <rate>%]" or "<amount> + gst" / "<amount> + st" / "<amount> + <rate>%"
  const taxPrefix = /^(?:tax|gst|st)\s+(.+?)(?:\s+(?:at|@)\s*(\d+(?:\.\d+)?)\s*%?)?$/i.exec(expr);
  if (taxPrefix) {
    const baseAmount = parseAmountTerm(taxPrefix[1]);
    const rate = taxPrefix[2] ? Number(taxPrefix[2]) : DEFAULT_FBR_TAX_RATE;
    if (baseAmount === null || baseAmount <= 0 || !Number.isFinite(rate) || rate < 0 || rate > 100) return null;
    const taxAmount = (baseAmount * rate) / 100;
    return finalizeResult("tax_add", trimmed, baseAmount + taxAmount, locale, { baseAmount, taxRate: rate, taxAmount });
  }

  const plusTax = /^(.+?)\s*\+\s*(?:gst|st|tax|(\d+(?:\.\d+)?)\s*%)$/i.exec(expr);
  if (plusTax) {
    const baseAmount = parseAmountTerm(plusTax[1]);
    const rate = plusTax[2] ? Number(plusTax[2]) : DEFAULT_FBR_TAX_RATE;
    if (baseAmount === null || baseAmount <= 0 || !Number.isFinite(rate) || rate < 0 || rate > 100) return null;
    const taxAmount = (baseAmount * rate) / 100;
    return finalizeResult("tax_add", trimmed, baseAmount + taxAmount, locale, { baseAmount, taxRate: rate, taxAmount });
  }

  // 3. "<amount> - <rate>%" (percentage discount)
  const minusPercent = /^(.+?)\s*-\s*(\d+(?:\.\d+)?)\s*%$/.exec(expr);
  if (minusPercent) {
    const baseAmount = parseAmountTerm(minusPercent[1]);
    const rate = Number(minusPercent[2]);
    if (baseAmount === null || !Number.isFinite(rate) || rate < 0 || rate > 100) return null;
    const discount = (baseAmount * rate) / 100;
    return finalizeResult("arithmetic", trimmed, baseAmount - discount, locale);
  }

  // 4. "<amount> * <rate>%" or "<rate>% of <amount>"
  const mulPercent = /^(.+?)\s*\*\s*(\d+(?:\.\d+)?)\s*%$/.exec(expr);
  const ofPercent = /^(\d+(?:\.\d+)?)\s*%\s+of\s+(.+)$/i.exec(expr);
  if ((mulPercent && isSingleFactorTerm(mulPercent[1])) || ofPercent) {
    const rate = Number(mulPercent ? mulPercent[2] : ofPercent![1]);
    const baseAmount = parseAmountTerm(mulPercent ? mulPercent[1] : ofPercent![2]);
    if (baseAmount === null || !Number.isFinite(rate) || rate < 0 || rate > 1000) return null;
    const result = (baseAmount * rate) / 100;
    return finalizeResult("tax_only", trimmed, result, locale, {
      baseAmount,
      taxRate: rate,
      taxAmount: result,
    });
  }

  // 5. Special division by 1.18 (FBR tax extraction shortcut like "177000 / 1.18")
  const divTax = /^(.+?)\s*\/\s*1\.18$/.exec(expr);
  if (divTax && isSingleFactorTerm(divTax[1])) {
    const total = parseAmountTerm(divTax[1]);
    if (total !== null && total > 0) {
      const baseAmount = total / 1.18;
      const taxAmount = total - baseAmount;
      return finalizeResult("tax_extract", trimmed, total, locale, {
        baseAmount,
        taxRate: 18,
        taxAmount,
      });
    }
  }

  // 6. Standard arithmetic: require at least one operator (+ - * /) OR a Pakistani magnitude unit (e.g. "2.5 lakh").
  const hasOperator = /[+\-*/]/.test(expr.replace(/^-/, ""));
  if (!hasOperator && !hasUnit) return null;

  const value = parseArithmetic(expr);
  if (value === null) return null;
  return finalizeResult("arithmetic", trimmed, value, locale);
}
