import { db } from "@/lib/db";
import { FbrSimulator, getFbrAdapter, callFbrPostOnly, callFbrValidate } from "@/lib/fbr-api";
import {
  getActiveFbrToken,
  getFbrConfig,
  parseAssignedScenarios,
  shouldUseLiveFbrApi,
} from "@/lib/fbr-config";
import { defaultSandboxScenarioId } from "@/lib/fbr-constants";
import { buyerRegistrationType, inferProvinceFromAddress } from "@/lib/document-print";
import {
  assembleFbrInvoicePayload,
  fbrBuyerRegNo,
  fbrInvoiceType,
  normalizeFbrRegNo,
  serializeFbrPayload,
} from "@/lib/fbr-payload";
import { sellerNtnForFbr } from "@/lib/fbr-registration";
import { listFbrUoms } from "@/lib/fbr-refdata";
import { resolveCompanyForSession } from "@/lib/company-context";
import { mergeSandboxFbrAlignment } from "@/lib/fbr-scenario-line";
import { getScenarioFixture } from "@/lib/fbr-scenarios";
import { getScenarioBuyerProfile } from "@/lib/fbr-sandbox-buyers";
import { syncDocumentScenarioBuyer } from "@/lib/fbr-scenario-buyer-sync";
import {
  formatValidationErrors,
  validateFbrDocument,
  validateFbrPayload,
} from "@/lib/fbr-validation";
import { nowIso, validateNtn } from "@/lib/format";
import type { Company, DocumentWithRelations, FbrConfig, Party } from "@/types/database";
import { isDocumentSandboxFiscal } from "@/lib/fbr-sandbox-access";
import { getSession } from "@/lib/auth/session";
import { isSuperadmin } from "@/lib/auth/roles";
import { readProductionLiveAt } from "@/lib/superadmin/platform-company-ops-persist";
import { isSaleInvoiceType } from "@/lib/sale-invoice-workflow";
import type { PreloadedHsUomCache } from "@/lib/fbr-hs-uom";
import { scheduleBackground } from "@/lib/schedule-background";
import { notify } from "@/lib/notifications";

export { buildDemoFbrQrPayload, FbrSimulator, FbrApiAdapter, getFbrAdapter } from "@/lib/fbr-api";
export type { FbrAdapter } from "@/lib/fbr-api";

export type FiscalizePreloadedContext = {
  tenantId: string;
  doc: DocumentWithRelations;
  party: Party | null;
  partyRegionName?: string | null;
  company: Company | null;
  config: FbrConfig;
  productionLiveAt: string | null;
  isSuperadminUser: boolean;
  originalDoc?: DocumentWithRelations | null;
  fbrUoms: { code: string; name: string }[];
  attemptCount: number;
  hsUomCache?: PreloadedHsUomCache;
  /** True when commit_save_document_bundle already set fbrStatus = 'pending' in the same transaction. */
  alreadyPending?: boolean;
  /** Open approval id to consume atomically if FBR accepts the invoice. */
  approvalId?: string | null;
  /** Actor id excluded from approval-consumed notifications. */
  actorId?: string | null;
};

type FbrLogEntry = {
  attemptNumber: number;
  requestPayload: string;
  responsePayload: string;
  httpStatus: number;
  submittedAt: string;
};

type FbrDocPatch = {
  status?: string;
  fbrStatus?: string;
  fbrIrn?: string | null;
  fbrInvoiceNumber?: string | null;
  fbrQrPayload?: string | null;
  fbrEnvironment?: string;
  scenarioId?: string;
};

type ConsumedApprovalRow = {
  id: string;
  tenantId: string;
  documentId: string;
  assignedTo: string;
  requestedBy: string;
};

function resolveProvince(stored: string | undefined | null, address: string | undefined | null, regionName?: string) {
  if (stored?.trim()) return stored.trim();
  if (regionName?.trim()) return regionName.trim();
  if (address?.trim()) return inferProvinceFromAddress(address);
  return "Sindh";
}

/** PRAL requires this field. The party's Registered / Unregistered toggle is the source of truth; the NTN rule is only a fallback for a party with no stored choice. */
function resolveBuyerRegistrationType(party: Party | null): "Registered" | "Unregistered" {
  if (party?.registrationType === "Registered" || party?.registrationType === "Unregistered") {
    return party.registrationType;
  }
  return buyerRegistrationType(party);
}

function resolveSandboxBuyerFields(
  scenarioId: string | undefined,
  party: Party | null,
  buyerProvince: string,
  isSandbox: boolean
) {
  if (!isSandbox || !scenarioId?.trim()) {
    const buyerRegistrationType = resolveBuyerRegistrationType(party);
    return {
      buyerRegistrationType,
      buyerNTNCNIC: fbrBuyerRegNo(party),
      buyerBusinessName: party?.name || "",
      buyerProvince,
      buyerAddress: party?.address || "",
    };
  }

  const fixture = getScenarioFixture(scenarioId);
  if (!fixture) {
    const buyerRegistrationType = resolveBuyerRegistrationType(party);
    return {
      buyerRegistrationType,
      buyerNTNCNIC: fbrBuyerRegNo(party),
      buyerBusinessName: party?.name || "",
      buyerProvince,
      buyerAddress: party?.address || "",
    };
  }

  if (party) {
    return {
      buyerRegistrationType: resolveBuyerRegistrationType(party),
      buyerNTNCNIC: fbrBuyerRegNo(party),
      buyerBusinessName: party.name || "",
      buyerProvince,
      buyerAddress: party.address || "",
    };
  }

  const profile = getScenarioBuyerProfile(scenarioId);
  const buyerNTNCNIC =
    profile.key === "registered"
      ? normalizeFbrRegNo(profile.ntn)
      : profile.key === "unregistered_with_cnic"
        ? normalizeFbrRegNo(profile.cnic)
        : "";

  return {
    buyerRegistrationType: profile.registrationType,
    buyerNTNCNIC,
    buyerBusinessName: profile.name,
    buyerProvince: profile.province || buyerProvince,
    buyerAddress: profile.address,
  };
}

async function superadminSandboxFiscal(
  doc: { fbrEnvironment?: string | null },
  config: Parameters<typeof isDocumentSandboxFiscal>[1],
  productionLiveAt: string | null,
) {
  if (!isDocumentSandboxFiscal(doc, config, { productionLiveAt })) return false;
  try {
    const session = await getSession();
    return isSuperadmin(session?.role);
  } catch {
    return false;
  }
}

function wrapFbrAuditResponse(phase: "validate" | "post" | "submit", body: Record<string, unknown>) {
  return JSON.stringify({ phase, body });
}

function isDebitNoteType(docType: string) {
  return docType === "sale_return" || docType === "debit_note";
}

async function persistFbrOutcome(args: {
  documentId: string;
  tenantId: string;
  documentNumber: string;
  logs: FbrLogEntry[];
  docPatch?: FbrDocPatch | null;
  consumeApprovalId?: string | null;
  actorId?: string | null;
}): Promise<{ approvalConsumed: boolean }> {
  const now = nowIso();
  if (process.env.VITEST !== "true") {
    try {
      const rpcRes = await db.rpc<{ ok?: boolean; consumedApproval?: ConsumedApprovalRow | null }>(
        "commit_fbr_submission_result",
        {
          p_args: {
            documentId: args.documentId,
            tenantId: args.tenantId,
            logs: args.logs,
            docPatch: args.docPatch ?? null,
            consumeApprovalId: args.consumeApprovalId ?? null,
            now,
          },
        },
      );
      const consumed = rpcRes?.consumedApproval;
      if (consumed) {
        scheduleBackground(() =>
          notify({
            tenantId: consumed.tenantId,
            userIds: [...new Set([consumed.assignedTo, consumed.requestedBy])].filter(
              (id) => id !== args.actorId,
            ),
            kind: "fiscalize_sent",
            title: `Sent to FBR: invoice ${args.documentNumber}`.trim(),
            body: "The invoice was accepted by FBR.",
            href: `/approvals/fiscalize/${consumed.id}`,
          }),
        );
      }
      return { approvalConsumed: Boolean(consumed || !args.consumeApprovalId) };
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error ?? "");
      if (!/commit_fbr_submission_result|PGRST202|does not exist/i.test(msg)) {
        throw error;
      }
    }
  }

  for (const log of args.logs) {
    await db.fbrSubmissionLog.create({
      data: {
        invoiceId: args.documentId,
        requestPayload: log.requestPayload,
        responsePayload: log.responsePayload,
        httpStatus: log.httpStatus,
        attemptNumber: log.attemptNumber,
        submittedAt: log.submittedAt || now,
      },
    });
  }
  if (args.docPatch) {
    await db.document.update({
      where: { id: args.documentId },
      data: { ...args.docPatch, updatedAt: now },
    });
  }
  return { approvalConsumed: false };
}

export async function buildFbrPayload(
  doc: DocumentWithRelations,
  party: Party | null,
  preloaded?: {
    company: Company | null;
    config: FbrConfig;
    fbrUoms: { code: string; name: string }[];
    partyRegionName?: string | null;
    productionLiveAt: string | null;
    sandbox: boolean;
    token?: string;
    hsUomCache?: PreloadedHsUomCache;
  },
) {
  let company: Company | null;
  let config: FbrConfig;
  let fbrUoms: { code: string; name: string }[];
  let regionName: string | undefined;
  let sandbox: boolean;

  if (preloaded) {
    company = preloaded.company;
    config = preloaded.config;
    fbrUoms = preloaded.fbrUoms;
    regionName = preloaded.partyRegionName ?? undefined;
    sandbox = preloaded.sandbox;
  } else {
    const [loadedCompany, loadedConfig, loadedUoms, loadedRegion] = await Promise.all([
      resolveCompanyForSession(),
      getFbrConfig(),
      listFbrUoms(),
      party?.regionId ? db.region.findUnique({ where: { id: party.regionId } }) : Promise.resolve(null),
    ]);
    company = loadedCompany;
    config = loadedConfig;
    fbrUoms = loadedUoms;
    regionName = loadedRegion?.name;
    const productionLiveAt = await readProductionLiveAt(config.tenantId);
    sandbox = await superadminSandboxFiscal(doc, config, productionLiveAt);
  }

  const buyerProvince = resolveProvince(party?.province, party?.address, regionName);
  const sellerProvince = resolveProvince(company?.province, company?.address);

  const scenarioId = sandbox
    ? doc.scenarioId || defaultSandboxScenarioId(parseAssignedScenarios(config))
    : undefined;

  const buyerFields = resolveSandboxBuyerFields(scenarioId, party, buyerProvince, sandbox);

  return await assembleFbrInvoicePayload({
    invoiceType: fbrInvoiceType(doc),
    invoiceDate: doc.date,
    sellerNTNCNIC: sellerNtnForFbr(company?.tenantId, company?.ntn),
    sellerBusinessName: company?.name || "",
    sellerProvince,
    sellerAddress: company?.address || "",
    buyerNTNCNIC: buyerFields.buyerNTNCNIC,
    buyerBusinessName: buyerFields.buyerBusinessName,
    buyerProvince: buyerFields.buyerProvince,
    buyerAddress: buyerFields.buyerAddress,
    buyerRegistrationType: buyerFields.buyerRegistrationType,
    invoiceRefNo: isDebitNoteType(doc.type) ? doc.invoiceRefNo || "" : "",
    scenarioId,
    lines: doc.lines,
    fbrUoms,
    fbrToken: preloaded?.token,
    hsUomCache: preloaded?.hsUomCache,
  });
}

export async function fiscalizeInvoice(
  documentId: string,
  mode: "online" | "offline" | "retry" = "online",
  preloaded?: FiscalizePreloadedContext,
) {
  let doc = preloaded
    ? preloaded.doc
    : ((await db.document.findUnique({
        where: { id: documentId },
        include: { lines: true },
      })) as DocumentWithRelations | null);
  if (!doc) throw new Error("Invoice not found");
  if (doc.cancelled) throw new Error("Cancelled documents cannot be fiscalized");
  if (doc.fbrStatus === "fiscalized") throw new Error("Document is already fiscalized and cannot be re-submitted");
  if (doc.fbrStatus === "pending" && !preloaded?.alreadyPending) {
    throw new Error("FBR submission is pending. Check its outcome before retrying.");
  }

  const config = preloaded ? preloaded.config : await getFbrConfig();
  const productionLiveAt = preloaded ? preloaded.productionLiveAt : await readProductionLiveAt(config.tenantId);
  const sandboxFiscal = preloaded
    ? preloaded.isSuperadminUser && isDocumentSandboxFiscal(doc, config, { productionLiveAt })
    : await superadminSandboxFiscal(doc, config, productionLiveAt);

  if (
    !sandboxFiscal &&
    (doc.fbrEnvironment === "sandbox" || Boolean(doc.scenarioId?.trim()))
  ) {
    doc = { ...doc, fbrEnvironment: "production", scenarioId: "" };
    if (!preloaded?.alreadyPending) {
      await db.document.update({
        where: { id: doc.id },
        data: { fbrEnvironment: "production", scenarioId: "", updatedAt: nowIso() },
      });
    }
  }

  let party: Party | null;
  let company: Company | null;
  let originalDoc: DocumentWithRelations | null = null;
  let fbrUoms: { code: string; name: string }[];
  let attemptCount: number;
  let partyRegionName: string | null | undefined;

  if (preloaded) {
    party = preloaded.party
      ? preloaded.party
      : sandboxFiscal && doc.scenarioId?.trim()
        ? await syncDocumentScenarioBuyer(doc)
        : null;
    company = preloaded.company;
    originalDoc = preloaded.originalDoc ?? null;
    fbrUoms = preloaded.fbrUoms;
    attemptCount = preloaded.attemptCount;
    partyRegionName = preloaded.partyRegionName;
  } else {
    const [loadedParty, loadedCompany, loadedOrig, loadedUoms, loadedCount] = await Promise.all([
      doc.partyId
        ? (db.party.findUnique({ where: { id: doc.partyId } }) as Promise<Party | null>)
        : sandboxFiscal && doc.scenarioId?.trim()
          ? syncDocumentScenarioBuyer(doc)
          : Promise.resolve(null),
      resolveCompanyForSession(),
      isDebitNoteType(doc.type) && doc.sourceId
        ? (db.document.findUnique({
            where: { id: doc.sourceId },
            include: { lines: true },
          }) as Promise<DocumentWithRelations | null>)
        : Promise.resolve(null),
      listFbrUoms(),
      db.fbrSubmissionLog.count({ where: { invoiceId: doc.id } }),
    ]);
    party = loadedParty;
    company = loadedCompany;
    originalDoc = loadedOrig;
    fbrUoms = loadedUoms;
    attemptCount = loadedCount;
    if (party?.regionId) {
      const region = await db.region.findUnique({ where: { id: party.regionId } });
      partyRegionName = region?.name ?? null;
    }
  }

  if (party?.ntn && !validateNtn(party.ntn) && !party.cnic) {
    throw new Error("Buyer NTN/STRN format is invalid");
  }

  // Scenario line alignment is sandbox-only; never merge fixture values into a
  // production payload even if a stale scenarioId survives on the document.
  const sandboxScenario =
    sandboxFiscal && doc.scenarioId?.trim() ? doc.scenarioId.trim() : undefined;
  const docForFbr = sandboxScenario && !isSaleInvoiceType(doc.type)
      ? {
          ...doc,
          lines: doc.lines.map((line) => mergeSandboxFbrAlignment(line, sandboxScenario)),
        }
      : doc;

  const validationIssues = validateFbrDocument(docForFbr, party, {
    company,
    isDebitNote: isDebitNoteType(doc.type),
    originalDoc,
  });
  if (validationIssues.length && mode !== "offline") {
    throw new Error(formatValidationErrors(validationIssues));
  }

  const fiscalEnv = sandboxFiscal ? "sandbox" : "production";
  const token = await getActiveFbrToken(config, fiscalEnv);
  const attempt = attemptCount + 1;
  const payload = await buildFbrPayload(docForFbr, party, {
    company,
    config,
    fbrUoms,
    partyRegionName,
    productionLiveAt,
    sandbox: sandboxFiscal,
    token,
    hsUomCache: preloaded?.hsUomCache,
  });
  const payloadIssues = validateFbrPayload(payload);
  if (payloadIssues.length && mode !== "offline") {
    throw new Error(formatValidationErrors(payloadIssues));
  }

  const tenantId = preloaded?.tenantId || doc.tenantId || config.tenantId;
  const requestPayload = serializeFbrPayload(payload);

  if (mode === "offline") {
    const localRef = `PROV-${doc.number}`;
    await persistFbrOutcome({
      documentId: doc.id,
      tenantId,
      documentNumber: doc.number,
      logs: [
        {
          attemptNumber: attempt,
          requestPayload,
          responsePayload: JSON.stringify({ status: "provisional", localRef }),
          httpStatus: 0,
          submittedAt: nowIso(),
        },
      ],
      docPatch: {
        fbrStatus: "provisional",
        status: "posted",
        fbrIrn: localRef,
        fbrEnvironment: fiscalEnv,
      },
    });
    return { status: "provisional", irn: localRef, approvalConsumed: false };
  }

  if (!preloaded?.alreadyPending) {
    await db.document.update({
      where: { id: doc.id },
      data: {
        fbrStatus: "pending",
        status: "posted",
        fbrEnvironment: fiscalEnv,
        updatedAt: nowIso(),
      },
    });
  }

  let submissionStarted = false;
  const pendingLogs: FbrLogEntry[] = [];
  try {
    const useLiveApi = shouldUseLiveFbrApi(config, fiscalEnv, token);
    if (!useLiveApi && fiscalEnv === "production") {
      await persistFbrOutcome({
        documentId: doc.id,
        tenantId,
        documentNumber: doc.number,
        logs: [],
        docPatch: { fbrStatus: "failed", fbrEnvironment: "production", scenarioId: "" },
      });
      return {
        status: "failed",
        message: "Production bearer token is not saved for this company. Save it on the company FBR tab, then post again.",
        approvalConsumed: false,
      };
    }

    let result: {
      ok: boolean;
      httpStatus: number;
      irn?: string;
      qr?: string;
      message: string;
      body: Record<string, unknown>;
    };

    if (useLiveApi) {
      const validateResult = preloaded
        ? await callFbrValidate(payload, fiscalEnv, { config, token })
        : await callFbrValidate(payload, fiscalEnv);
      pendingLogs.push({
        attemptNumber: attempt,
        requestPayload,
        responsePayload: wrapFbrAuditResponse("validate", validateResult.body),
        httpStatus: validateResult.httpStatus,
        submittedAt: nowIso(),
      });

      if (!validateResult.valid) {
        await persistFbrOutcome({
          documentId: doc.id,
          tenantId,
          documentNumber: doc.number,
          logs: pendingLogs,
          docPatch: { fbrStatus: "failed" },
        });
        return { status: "failed", message: validateResult.message, approvalConsumed: false };
      }

      submissionStarted = true;
      const postResult = preloaded
        ? await callFbrPostOnly(payload, fiscalEnv, { config, token })
        : await callFbrPostOnly(payload, fiscalEnv);
      pendingLogs.push({
        attemptNumber: attempt,
        requestPayload,
        responsePayload: wrapFbrAuditResponse("post", postResult.body),
        httpStatus: postResult.httpStatus,
        submittedAt: nowIso(),
      });

      result = {
        ok: postResult.ok,
        httpStatus: postResult.httpStatus,
        irn: postResult.invoiceNumber,
        qr: postResult.qr,
        message: postResult.message,
        body: postResult.body,
      };
    } else {
      const adapter = process.env.VITEST === "true" ? await getFbrAdapter() : FbrSimulator;
      submissionStarted = true;
      result = await adapter.submit(payload);
      pendingLogs.push({
        attemptNumber: attempt,
        requestPayload,
        responsePayload: wrapFbrAuditResponse("submit", result.body),
        httpStatus: result.httpStatus,
        submittedAt: nowIso(),
      });
    }

    if (result.ok) {
      const fbrNumber = result.irn || "";
      const outcome = await persistFbrOutcome({
        documentId: doc.id,
        tenantId,
        documentNumber: doc.number,
        logs: pendingLogs,
        docPatch: {
          fbrStatus: "fiscalized",
          fbrIrn: fbrNumber,
          fbrInvoiceNumber: fbrNumber,
          fbrQrPayload: result.qr ?? null,
        },
        consumeApprovalId: preloaded?.approvalId ?? null,
        actorId: preloaded?.actorId ?? null,
      });
      const docType = doc.type;
      const docId = doc.id;
      scheduleBackground(async () => {
        const { maybeEnqueueDocumentEmail } = await import("@/lib/document-email/automation");
        await maybeEnqueueDocumentEmail({
          documentType: docType,
          documentId: docId,
          trigger: "on_fbr_fiscalized",
        });
      });
      return { status: "fiscalized", irn: fbrNumber, approvalConsumed: outcome.approvalConsumed };
    }

    await persistFbrOutcome({
      documentId: doc.id,
      tenantId,
      documentNumber: doc.number,
      logs: pendingLogs,
      docPatch: { fbrStatus: "failed" },
    });
    return { status: "failed", message: result.message, approvalConsumed: false };
  } catch (error) {
    const reason = error instanceof Error ? error.message : "FBR gateway request failed.";
    const message = submissionStarted
      ? `FBR submission result is unknown. Check the FBR portal before retrying. ${reason}`
      : `FBR validation could not be completed. You can retry. ${reason}`;
    pendingLogs.push({
      attemptNumber: attempt,
      requestPayload,
      responsePayload: wrapFbrAuditResponse(submissionStarted ? "post" : "validate", {
        status: submissionStarted ? "unknown" : "Invalid",
        error: message,
      }),
      httpStatus: 0,
      submittedAt: nowIso(),
    });
    await persistFbrOutcome({
      documentId: doc.id,
      tenantId,
      documentNumber: doc.number,
      logs: pendingLogs,
      docPatch: submissionStarted ? null : { fbrStatus: "failed" },
    });
    return { status: "failed", message, approvalConsumed: false };
  }
}

export async function processFbrQueue() {
  const pending = await db.document.findMany({
    where: {
      type: { in: ["sale_invoice", "sale_invoice_nontax", "sale_return", "debit_note"] },
      fbrStatus: { in: ["failed", "provisional"] },
      cancelled: false,
    },
  });
  const results = [];
  for (const d of pending) {
    if (d.fbrStatus === "fiscalized") continue;
    const attempt = await db.fbrSubmissionLog.count({ where: { invoiceId: d.id } });
    if (attempt >= 5) continue;
    await new Promise((r) => setTimeout(r, Math.min(attempt * 500, 3000)));
    results.push(await fiscalizeInvoice(d.id, "retry"));
  }
  return results;
}
