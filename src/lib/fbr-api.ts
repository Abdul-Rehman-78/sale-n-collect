import QRCode from "qrcode";
import { FBR_ENDPOINTS, fbrErrorMessage } from "@/lib/fbr-constants";
import { getActiveFbrToken, getFbrConfig, resolveFbrApiEnvironment } from "@/lib/fbr-config";
import { fbrOutboundFetch } from "@/lib/fbr-http";
import { cleanFbrInvoicePayload, serializeFbrPayload, type FbrInvoicePayload } from "@/lib/fbr-payload";
import { formatValidationErrors, validateFbrPayload } from "@/lib/fbr-validation";
import type { FbrConfig } from "@/types/database";

export type FbrCallOptions = {
  config?: FbrConfig;
  token?: string;
};

export type FbrApiResult = {
  ok: boolean;
  httpStatus: number;
  valid: boolean;
  invoiceNumber?: string;
  irn?: string;
  qr?: string;
  message: string;
  body: Record<string, unknown>;
  itemErrors?: { errorCode: string; error: string; itemSNo?: string }[];
};

function parseFbrResponse(httpStatus: number, body: Record<string, unknown>): FbrApiResult {
  const validationResponse = (body.validationResponse ?? {}) as Record<string, unknown>;
  const statusCode = String(body.statusCode ?? validationResponse.statusCode ?? "");
  const valid = statusCode === "00" || body.status === "Valid" || validationResponse.status === "Valid";

  const invoiceStatuses = (body.invoiceStatuses ?? validationResponse.invoiceStatuses ?? []) as Record<
    string,
    unknown
  >[];
  const itemErrors = invoiceStatuses
    .filter((s) => String(s.statusCode) === "01" || s.status === "Invalid")
    .map((s) => ({
      errorCode: String(s.errorCode ?? ""),
      error: String(s.error ?? s.errorMessage ?? ""),
      itemSNo: s.itemSNo ? String(s.itemSNo) : undefined,
    }));

  const invoiceNumber = String(
    body.invoiceNumber ?? body.fbrInvoiceNumber ?? body.invoiceNo ?? validationResponse.invoiceNumber ?? ""
  );

  const errorCode = String(
    body.errorCode ??
      validationResponse.errorCode ??
      body.Code ??
      itemErrors[0]?.errorCode ??
      ""
  );
  const errorMsg = String(
    body.error ??
      body.errorMessage ??
      validationResponse.error ??
      validationResponse.errorMessage ??
      itemErrors[0]?.error ??
      ""
  );

  let message = valid ? "Valid" : fbrErrorMessage(errorCode, errorMsg || "FBR validation failed");
  if (itemErrors.length) {
    message = itemErrors.map((e) => fbrErrorMessage(e.errorCode, e.error)).join("; ");
  }

  return {
    ok: httpStatus === 200 && valid,
    httpStatus,
    valid,
    invoiceNumber: invoiceNumber || undefined,
    irn: invoiceNumber || undefined,
    message,
    body,
    itemErrors: itemErrors.length ? itemErrors : undefined,
  };
}

async function buildQrForInvoiceNumber(invoiceNumber: string) {
  return QRCode.toDataURL(invoiceNumber, {
    errorCorrectionLevel: "M",
    version: 2,
    width: 96,
    margin: 1,
  });
}

function prepareFbrPayload(payload: FbrInvoicePayload | Record<string, unknown>) {
  return cleanFbrInvoicePayload(payload as FbrInvoicePayload);
}

function fbrRequestBody(payload: FbrInvoicePayload | Record<string, unknown>) {
  const cleaned = prepareFbrPayload(payload);
  const issues = validateFbrPayload(cleaned);
  if (issues.length) {
    throw new Error(formatValidationErrors(issues));
  }
  return serializeFbrPayload(cleaned);
}

function tryParseFbrJson(raw: string): Record<string, unknown> | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const attempts = [
    trimmed,
    trimmed.replace(/,\s*}/g, "}").replace(/,\s*]/g, "]"),
  ];
  for (const candidate of attempts) {
    try {
      return JSON.parse(candidate) as Record<string, unknown>;
    } catch {
      continue;
    }
  }
  return null;
}

async function readFbrHttpBody(res: Response): Promise<Record<string, unknown>> {
  const raw = await res.text();
  const parsed = tryParseFbrJson(raw);
  if (parsed) return parsed;
  const embedded = tryParseFbrJson(raw.replace(/^[\s\S]*?(\{[\s\S]*\})[\s\S]*$/m, "$1"));
  if (embedded) return embedded;
  return { raw };
}

export async function callFbrValidate(
  payload: FbrInvoicePayload | Record<string, unknown>,
  targetEnvironment?: "sandbox" | "production",
  options?: FbrCallOptions,
): Promise<FbrApiResult> {
  const config = options?.config ?? (await getFbrConfig());
  const apiEnv = resolveFbrApiEnvironment(config, targetEnvironment);
  const token = options?.token !== undefined ? options.token : await getActiveFbrToken(config, apiEnv);
  if (!token) {
    return {
      ok: false,
      httpStatus: 401,
      valid: false,
      message: "FBR bearer token not configured.",
      body: { error: "missing_token" },
    };
  }

  const url =
    apiEnv === "production" ? FBR_ENDPOINTS.validateProduction : FBR_ENDPOINTS.validateSandbox;
  const res = await fbrOutboundFetch(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json; charset=utf-8",
      Accept: "application/json",
    },
    body: fbrRequestBody(payload),
  });

  const body = await readFbrHttpBody(res);

  if (res.status === 401) {
    return { ok: false, httpStatus: 401, valid: false, message: "FBR token unauthorized (401).", body };
  }
  if (res.status >= 500) {
    const code = String(body.Code ?? body.errorCode ?? "");
    const err = String(body.error ?? body.errorMessage ?? "");
    const message =
      code === "03"
        ? fbrErrorMessage(code, err || "FBR rejected the request body as malformed JSON.")
        : err || "FBR server error — retry later.";
    return { ok: false, httpStatus: res.status, valid: false, message, body };
  }

  return parseFbrResponse(res.status, body);
}

export async function callFbrPost(
  payload: FbrInvoicePayload | Record<string, unknown>,
  targetEnvironment?: "sandbox" | "production",
  options?: FbrCallOptions,
): Promise<FbrApiResult> {
  const validateResult = await callFbrValidate(payload, targetEnvironment, options);
  if (!validateResult.valid) return validateResult;
  return callFbrPostOnly(payload, targetEnvironment, options);
}

export async function callFbrPostOnly(
  payload: FbrInvoicePayload | Record<string, unknown>,
  targetEnvironment?: "sandbox" | "production",
  options?: FbrCallOptions,
): Promise<FbrApiResult> {
  const config = options?.config ?? (await getFbrConfig());
  const apiEnv = resolveFbrApiEnvironment(config, targetEnvironment);
  const token = options?.token !== undefined ? options.token : await getActiveFbrToken(config, apiEnv);
  if (!token) {
    return {
      ok: false,
      httpStatus: 401,
      valid: false,
      message: "FBR bearer token not configured.",
      body: { error: "missing_token" },
    };
  }

  const url = apiEnv === "production" ? FBR_ENDPOINTS.postProduction : FBR_ENDPOINTS.postSandbox;

  const res = await fbrOutboundFetch(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json; charset=utf-8",
      Accept: "application/json",
    },
    body: fbrRequestBody(payload),
  });

  const body = await readFbrHttpBody(res);

  if (res.status >= 500) {
    const code = String(body.Code ?? body.errorCode ?? "");
    const err = String(body.error ?? body.errorMessage ?? "");
    const message =
      code === "03"
        ? fbrErrorMessage(code, err || "FBR rejected the request body as malformed JSON.")
        : err || "FBR server error — retry later.";
    return { ok: false, httpStatus: res.status, valid: false, message, body };
  }

  const parsed = parseFbrResponse(res.status, body);
  if (parsed.ok && parsed.invoiceNumber) {
    parsed.qr = await buildQrForInvoiceNumber(parsed.invoiceNumber);
  }
  return parsed;
}

export type FbrAdapter = {
  submit: (payload: Record<string, unknown>) => Promise<{
    ok: boolean;
    httpStatus: number;
    irn?: string;
    qr?: string;
    message: string;
    body: Record<string, unknown>;
  }>;
};

export const FbrApiAdapter: FbrAdapter = {
  async submit(payload) {
    const result = await callFbrPost(payload);
    return {
      ok: result.ok,
      httpStatus: result.httpStatus,
      irn: result.invoiceNumber,
      qr: result.qr,
      message: result.message,
      body: result.body,
    };
  },
};

export const FbrSimulator: FbrAdapter = {
  async submit(payload) {
    await new Promise((r) => setTimeout(r, 120));
    const buyerNtn = String(payload.buyerNTNCNIC || "");
    if (String(payload.buyerBusinessName || "").toUpperCase().includes("FAIL") || buyerNtn.startsWith("0000000")) {
      return {
        ok: false,
        httpStatus: 422,
        message: "FBR simulator rejected invoice (buyer flagged).",
        body: { statusCode: "01", errorCode: "0002", error: "Invalid buyer NTN / test fail flag" },
      };
    }
    const scenario = payload.scenarioId ? String(payload.scenarioId) : "";
    const irn = `7000007DI${new Date().toISOString().slice(0, 10).replace(/-/g, "")}${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
    const qr = await buildQrForInvoiceNumber(irn);
    return {
      ok: true,
      httpStatus: 200,
      irn,
      qr,
      message: "Fiscalized (simulator)",
      body: {
        statusCode: "00",
        status: "Valid",
        invoiceNumber: irn,
        ...(scenario ? { scenarioId: scenario } : {}),
      },
    };
  },
};

export async function getFbrAdapter(): Promise<FbrAdapter> {
  const config = await getFbrConfig();
  if (config.useSimulator) return FbrSimulator;
  const token = await getActiveFbrToken(config);
  if (!token) return FbrSimulator;
  return FbrApiAdapter;
}

export async function buildDemoFbrQrPayload(
  doc: { number: string; date: string; grandTotal: number; fbrIrn: string },
  sellerNtn?: string | null
) {
  const content = doc.fbrIrn || doc.number;
  return QRCode.toDataURL(content, { errorCorrectionLevel: "M", version: 2, width: 96, margin: 1 });
}
