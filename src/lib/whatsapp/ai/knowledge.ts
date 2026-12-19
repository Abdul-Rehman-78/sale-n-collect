import "server-only";

import { createHash, randomUUID } from "node:crypto";
import { getSupabaseServiceRole } from "@/lib/supabase/server";
import { chunkKnowledgeText } from "./core";
import { extractKnowledgeText, validateKnowledgeUpload } from "./knowledge-extract";
import { embedCompanyKnowledge } from "./providers";
import { resolveLlmRuntimeProviders } from "@/lib/llm/config/resolve-purchase-import-chain";
import {
  adjustCompanyFileStorageBytes,
  assertStorageAllowance,
  recomputeCompanyStorage,
} from "@/lib/storage-quota/server";

const BUCKET = "company-whatsapp-knowledge";
const PAGE_BATCH = 16;
const check = <T,>(result: { data: T; error: { message: string } | null }): T => {
  if (result.error) throw new Error(result.error.message);
  return result.data;
};
const digest = (text: string) => createHash("sha256").update(text).digest("hex");

type AiSettingsRow = {
  tenantId: string;
  autoReplyEnabled: boolean;
  autoReplyActivatedAt?: string | null;
  behavior: Record<string, unknown>;
  embeddingProvider: string;
  embeddingModel: string;
  embeddingDimensions: number;
};

export async function readWhatsAppAiSettings(tenantId: string) {
  const db = getSupabaseServiceRole();
  const row = check(await db.from("CompanyWhatsAppAiSettings").select("*").eq("tenantId", tenantId).maybeSingle()) as AiSettingsRow | null;
  return row ?? {
    tenantId,
    autoReplyEnabled: false,
    behavior: {},
    embeddingProvider: "gemini",
    embeddingModel: "gemini-embedding-001",
    embeddingDimensions: 768,
  };
}

/**
 * The company's embedding profile follows the platform (or company-override) provider chain.
 * While the company has no indexed knowledge, keep it in step with the model the chain now
 * resolves to. If knowledge already exists under another model it stays pinned: those vectors
 * are only comparable to themselves, so the company must re-upload or reindex.
 */
export async function readWhatsAppAiSettingsSynced(tenantId: string, actor?: string) {
  const settings = await readWhatsAppAiSettings(tenantId);
  const providers = await resolveLlmRuntimeProviders(tenantId, "knowledge_embedding");
  const target = providers.find((entry) => (entry.provider === "gemini" || entry.provider === "cloudflare_workers_ai") && entry.model);
  if (!target?.model) return settings;
  if (target.provider === settings.embeddingProvider && target.model === settings.embeddingModel) return settings;
  const db = getSupabaseServiceRole();
  const active = check(await db.from("CompanyKnowledgeReindex").select("id").eq("tenantId", tenantId).eq("status", "processing").maybeSingle());
  if (active) return settings;
  const docs = check(await db.from("CompanyKnowledgeDocument").select("id").eq("tenantId", tenantId).neq("status", "removing").limit(1)) as Array<{ id: string }>;
  if (docs.length > 0) return settings;
  const saved = check(await db.from("CompanyWhatsAppAiSettings").upsert({
    tenantId,
    autoReplyEnabled: settings.autoReplyEnabled,
    autoReplyActivatedAt: settings.autoReplyActivatedAt ?? null,
    behavior: settings.behavior,
    embeddingProvider: target.provider,
    embeddingModel: target.model,
    embeddingDimensions: 768,
    ...(actor ? { updatedBy: actor } : {}),
    updatedAt: new Date().toISOString(),
  }, { onConflict: "tenantId" }).select("*").single());
  return saved as AiSettingsRow;
}

export async function saveWhatsAppAiSettings(tenantId: string, actor: string, input: {
  autoReplyEnabled: boolean;
  behavior: Record<string, unknown>;
  embeddingProvider?: string;
  embeddingModel?: string;
}) {
  const db = getSupabaseServiceRole();
  const current = await readWhatsAppAiSettings(tenantId);
  const provider = input.embeddingProvider ?? current.embeddingProvider;
  const model = input.embeddingModel ?? current.embeddingModel;
  const profileChanged = provider !== current.embeddingProvider || model !== current.embeddingModel;
  const activeReindex = check(await db.from("CompanyKnowledgeReindex").select("id").eq("tenantId", tenantId).eq("status", "processing").maybeSingle());
  if (activeReindex) throw new Error("AI settings cannot be changed while a knowledge corpus reindex is running.");
  const existingDocs = check(await db.from("CompanyKnowledgeDocument").select("id").eq("tenantId", tenantId)) as Array<{ id: string }>;
  if (profileChanged && existingDocs.length > 0) throw new Error("This company has indexed knowledge. Stage and finish a corpus reindex before changing the embedding profile.");
  if (provider !== "gemini" && provider !== "cloudflare_workers_ai") throw new Error("Select Gemini or Cloudflare Workers AI for knowledge embeddings.");
  if (!model.trim()) throw new Error("Enter an embedding model.");
  const activationTimestamp = !current.autoReplyEnabled && input.autoReplyEnabled ? new Date().toISOString() : current.autoReplyActivatedAt ?? null;
  const saved = check(await db.from("CompanyWhatsAppAiSettings").upsert({
    tenantId,
    autoReplyEnabled: input.autoReplyEnabled,
    autoReplyActivatedAt: activationTimestamp,
    behavior: input.behavior,
    embeddingProvider: provider,
    embeddingModel: model,
    embeddingDimensions: 768,
    updatedBy: actor,
    updatedAt: new Date().toISOString(),
  }, { onConflict: "tenantId" }).select("*").single());
  return saved as AiSettingsRow;
}

export async function listKnowledgeDocuments(tenantId: string) {
  const db = getSupabaseServiceRole();
  const documents = check(await db.from("CompanyKnowledgeDocument").select("id,title,sourceKind,activeRevisionId,status,createdAt,updatedAt").eq("tenantId", tenantId).neq("status", "removing").order("updatedAt", { ascending: false })) as Array<Record<string, unknown>>;
  const ids = documents.map((row) => row.id).filter((id): id is string => typeof id === "string");
  if (!ids.length) return [];
  const revisions = check(await db.from("CompanyKnowledgeRevision").select("id,documentId,status,filename,mimeType,chunkCount,indexedCount,error,createdAt,embeddingProvider,embeddingModel,reindexJobId").eq("tenantId", tenantId).in("documentId", ids).order("createdAt", { ascending: false })) as Array<Record<string, unknown>>;
  return documents.map((document) => ({
    ...document,
    revisions: revisions.filter((revision) => revision.documentId === document.id),
  }));
}

async function assertNoActiveKnowledgeReindex(tenantId: string) {
  const db = getSupabaseServiceRole();
  const active = check(await db.from("CompanyKnowledgeReindex").select("id").eq("tenantId", tenantId).eq("status", "processing").maybeSingle());
  if (active) throw new Error("Knowledge sources cannot be changed while a corpus reindex is running. Finish or retry the reindex first.");
}

export async function getKnowledgeReindex(tenantId: string) {
  const db = getSupabaseServiceRole();
  const [settings, job, providers] = await Promise.all([
    readWhatsAppAiSettings(tenantId),
    db.from("CompanyKnowledgeReindex").select("id,status,oldEmbeddingProvider,oldEmbeddingModel,newEmbeddingProvider,newEmbeddingModel,documentCount,error,createdAt,updatedAt").eq("tenantId", tenantId).order("createdAt", { ascending: false }).limit(1).maybeSingle(),
    resolveLlmRuntimeProviders(tenantId, "knowledge_embedding"),
  ]);
  if (job.error) throw new Error(job.error.message);
  return {
    profile: { provider: settings.embeddingProvider, model: settings.embeddingModel },
    job: job.data,
    profiles: providers.filter((entry) => entry.provider === "gemini" || entry.provider === "cloudflare_workers_ai").map((entry) => ({ provider: entry.provider, model: entry.model })),
  };
}

export async function beginKnowledgeReindex(tenantId: string, actor: string, profile: { provider: string; model: string }) {
  if ((profile.provider !== "gemini" && profile.provider !== "cloudflare_workers_ai") || !profile.model.trim()) throw new Error("Choose a Gemini or Cloudflare Workers AI embedding model.");
  const providers = await resolveLlmRuntimeProviders(tenantId, "knowledge_embedding");
  if (!providers.some((entry) => entry.provider === profile.provider && entry.model === profile.model)) throw new Error("Configure this embedding profile and its credential fallback before reindexing.");
  await assertNoActiveKnowledgeReindex(tenantId);
  const db = getSupabaseServiceRole();
  const result = check(await db.rpc("begin_company_knowledge_reindex", { p_tenant: tenantId, p_actor: actor, p_provider: profile.provider, p_model: profile.model })) as { ok: boolean; reason?: string; jobId?: string; noDocuments?: boolean; unchanged?: boolean; documentCount?: number };
  if (!result.ok) throw new Error(result.reason === "reindex_active" ? "A knowledge reindex is already running." : "Could not stage the knowledge reindex.");
  return result;
}

export async function runKnowledgeReindex(tenantId: string, jobId: string, deadlineAt = Date.now() + 140_000) {
  const db = getSupabaseServiceRole();
  const job = check(await db.from("CompanyKnowledgeReindex").select("id,status").eq("tenantId", tenantId).eq("id", jobId).maybeSingle()) as { id: string; status: string } | null;
  if (!job || job.status !== "processing") throw new Error("Active knowledge reindex not found.");
  await db.from("CompanyKnowledgeReindex").update({ updatedAt: new Date().toISOString() }).eq("tenantId", tenantId).eq("id", jobId);
  const revisions = check(await db.from("CompanyKnowledgeRevision").select("id,documentId,indexedCount,chunkCount,status").eq("tenantId", tenantId).eq("reindexJobId", jobId).neq("status", "ready").order("createdAt", { ascending: true })) as Array<{ id: string; documentId: string; indexedCount: number; chunkCount: number; status: string }>;
  for (const revision of revisions) {
    if (Date.now() >= deadlineAt) return { ok: true, status: "processing", jobId };
    const result = await indexKnowledgeRevision(tenantId, revision.documentId, revision.id, { deferActivation: true, deadlineAt });
    if (result.status === "processing") return { ok: true, status: "processing", jobId };
  }
  const activated = check(await db.rpc("activate_company_knowledge_reindex", { p_tenant: tenantId, p_job: jobId })) as { ok: boolean; reason?: string };
  if (!activated.ok) throw new Error(activated.reason === "incomplete" ? "Some knowledge revisions are not fully indexed. Retry the staged reindex to continue." : "Could not activate the staged knowledge profile.");
  return { ok: true, status: "ready", jobId };
}

export async function retryKnowledgeReindex(tenantId: string, jobId: string, deadlineAt = Date.now() + 140_000) {
  const db = getSupabaseServiceRole();
  const updated = check(await db.from("CompanyKnowledgeReindex").update({ status: "processing", error: null, updatedAt: new Date().toISOString() }).eq("tenantId", tenantId).eq("id", jobId).in("status", ["failed", "processing"]).select("id").maybeSingle());
  if (!updated) throw new Error("Knowledge reindex not found.");
  return runKnowledgeReindex(tenantId, jobId, deadlineAt);
}

export async function beginKnowledgeUpload(tenantId: string, actor: string, input: { title: string; filename: string; mimeType: string; size: number; documentId?: string }) {
  await assertNoActiveKnowledgeReindex(tenantId);
  const validated = validateKnowledgeUpload(input.filename, input.mimeType, input.size);
  const allowance = await assertStorageAllowance(tenantId, input.size);
  if (!allowance.ok) throw new Error(allowance.message);
  const title = input.title.trim().slice(0, 180) || validated.filename;
  const db = getSupabaseServiceRole();
  const settings = await readWhatsAppAiSettingsSynced(tenantId, actor);
  const revisionId = randomUUID();
  let documentId = input.documentId;
  let createdDocument = false;
  if (documentId) {
    const existing = check(await db.from("CompanyKnowledgeDocument").select("id,sourceKind").eq("tenantId", tenantId).eq("id", documentId).maybeSingle()) as { id: string; sourceKind: string } | null;
    if (!existing || existing.sourceKind !== "file") throw new Error("Knowledge document not found.");
  } else {
    documentId = randomUUID();
    createdDocument = true;
    check(await db.from("CompanyKnowledgeDocument").insert({ id: documentId, tenantId, title, sourceKind: "file", contentHash: `pending:${revisionId}`, status: "processing", createdBy: actor }));
  }
  const storagePath = `${tenantId}/${documentId}/${revisionId}/${validated.filename.replace(/[^\p{L}\p{N}._-]/gu, "_")}`;
  const revision = check(await db.from("CompanyKnowledgeRevision").insert({
    id: revisionId, tenantId, documentId, status: "processing", title, filename: validated.filename,
    mimeType: input.mimeType.split(";")[0]!.trim().toLowerCase(), storagePath,
    contentHash: `pending:${revisionId}`, embeddingProvider: settings.embeddingProvider,
    embeddingModel: settings.embeddingModel, embeddingDimensions: 768, preprocessVersion: 1, createdBy: actor,
  }).select("id").single());
  if (!revision) throw new Error("Could not stage the knowledge revision.");
  try {
    const signed = check(await db.storage.from(BUCKET).createSignedUploadUrl(storagePath));
    if (!signed) throw new Error("Could not create a private upload URL.");
    return { documentId, revisionId: revision.id, path: storagePath, token: signed.token, signedUrl: signed.signedUrl, createdDocument };
  } catch (error) {
    await db.from("CompanyKnowledgeRevision").delete().eq("tenantId", tenantId).eq("id", revisionId);
    if (createdDocument) await db.from("CompanyKnowledgeDocument").delete().eq("tenantId", tenantId).eq("id", documentId);
    throw error;
  }
}

async function discardStagedRevision(tenantId: string, documentId: string, revisionId: string, path: string, createdDocument: boolean) {
  const db = getSupabaseServiceRole();
  if (path) await db.storage.from(BUCKET).remove([path]).catch(() => undefined);
  await db.from("CompanyKnowledgeRevision").delete().eq("tenantId", tenantId).eq("id", revisionId);
  if (createdDocument) await db.from("CompanyKnowledgeDocument").delete().eq("tenantId", tenantId).eq("id", documentId);
  if (path) await recomputeCompanyStorage(tenantId).catch(() => undefined);
}

export async function createFaqRevision(tenantId: string, actor: string, input: { id?: string; question: string; answer: string }, opts: { deferIndex?: boolean } = {}) {
  await assertNoActiveKnowledgeReindex(tenantId);
  const question = input.question.trim().slice(0, 1000);
  const answer = input.answer.trim().slice(0, 5000);
  if (!question || !answer) throw new Error("Enter both a question and an answer.");
  const db = getSupabaseServiceRole();
  const settings = await readWhatsAppAiSettingsSynced(tenantId, actor);
  const documentId = input.id ?? randomUUID();
  const revisionId = randomUUID();
  const createdDocument = !input.id;
  if (input.id) {
    const existing = check(await db.from("CompanyKnowledgeDocument").select("id,sourceKind").eq("tenantId", tenantId).eq("id", documentId).maybeSingle()) as { id: string; sourceKind: string } | null;
    if (!existing || existing.sourceKind !== "faq") throw new Error("FAQ not found.");
  }
  const text = `Question: ${question}\nAnswer: ${answer}`;
  const contentHash = digest(text);
  const duplicate = check(await db.from("CompanyKnowledgeDocument").select("id,activeRevisionId").eq("tenantId", tenantId).eq("sourceKind", "faq").eq("contentHash", contentHash).eq("status", "ready").not("activeRevisionId", "is", null).maybeSingle()) as { id: string; activeRevisionId: string | null } | null;
  if (duplicate?.activeRevisionId) return { ok: true, documentId: duplicate.id, revisionId: duplicate.activeRevisionId, duplicate: true };
  if (createdDocument) {
    check(await db.from("CompanyKnowledgeDocument").insert({ id: documentId, tenantId, title: question, sourceKind: "faq", contentHash: `pending:${revisionId}`, status: "processing", createdBy: actor }));
  }
  check(await db.from("CompanyKnowledgeRevision").insert({ id: revisionId, tenantId, documentId, status: "processing", title: question, filename: question, mimeType: "text/plain", storagePath: "", contentHash, extractedText: text, embeddingProvider: settings.embeddingProvider, embeddingModel: settings.embeddingModel, embeddingDimensions: 768, preprocessVersion: 1, createdBy: actor }));
  try {
    if (opts.deferIndex) return { ok: true, documentId, revisionId, duplicate: false };
    return await indexKnowledgeRevision(tenantId, documentId, revisionId, { createdDocument });
  } catch (error) {
    if (createdDocument) await db.from("CompanyKnowledgeDocument").delete().eq("tenantId", tenantId).eq("id", documentId);
    throw error;
  }
}

export async function indexKnowledgeRevision(tenantId: string, documentId: string, revisionId: string, opts: { createdDocument?: boolean; deferActivation?: boolean; deadlineAt?: number } = {}) {
  const db = getSupabaseServiceRole();
  const revision = check(await db.from("CompanyKnowledgeRevision").select("*").eq("tenantId", tenantId).eq("documentId", documentId).eq("id", revisionId).maybeSingle()) as Record<string, unknown> | null;
  if (!revision) throw new Error("Knowledge revision not found.");
  if (["ready", "superseded"].includes(String(revision.status))) return { ok: true, documentId, revisionId, duplicate: false };
  check(await db.from("CompanyKnowledgeRevision").update({ status: "processing", error: null, updatedAt: new Date().toISOString() }).eq("tenantId", tenantId).eq("id", revisionId));
  const path = String(revision.storagePath ?? "");
  try {
    let text = typeof revision.extractedText === "string" ? revision.extractedText : "";
    let contentHash = String(revision.contentHash ?? "");
    if (!text) {
      const object = check(await db.storage.from(BUCKET).download(path));
      if (!object) throw new Error("The uploaded knowledge file could not be read.");
      const bytes = new Uint8Array(await object.arrayBuffer());
      text = await extractKnowledgeText(String(revision.filename), String(revision.mimeType), bytes);
      contentHash = digest(text);
      const duplicate = check(await db.from("CompanyKnowledgeDocument").select("id,activeRevisionId").eq("tenantId", tenantId).eq("sourceKind", String((check(await db.from("CompanyKnowledgeDocument").select("sourceKind").eq("id", documentId).eq("tenantId", tenantId).single()) as { sourceKind: string }).sourceKind)).eq("contentHash", contentHash).maybeSingle()) as { id: string; activeRevisionId: string | null } | null;
      if (duplicate && duplicate.id !== documentId) {
        await discardStagedRevision(tenantId, documentId, revisionId, path, Boolean(opts.createdDocument));
        return { ok: true, documentId: duplicate.id, revisionId: duplicate.activeRevisionId, duplicate: true };
      }
      if (duplicate?.id === documentId && duplicate.activeRevisionId) {
        const active = check(await db.from("CompanyKnowledgeRevision").select("contentHash").eq("tenantId", tenantId).eq("id", duplicate.activeRevisionId).maybeSingle()) as { contentHash: string } | null;
        if (active?.contentHash === contentHash) {
          await discardStagedRevision(tenantId, documentId, revisionId, path, false);
          return { ok: true, documentId, revisionId: duplicate.activeRevisionId, duplicate: true };
        }
      }
      const chunks = chunkKnowledgeText(text);
      check(await db.from("CompanyKnowledgeRevision").update({ extractedText: text, contentHash, chunkCount: chunks.length, status: "processing", error: null, updatedAt: new Date().toISOString() }).eq("tenantId", tenantId).eq("id", revisionId));
    }
    const chunks = chunkKnowledgeText(text);
    if (!chunks.length) throw new Error("No searchable text was found in this knowledge source.");
    const profile = { provider: String(revision.embeddingProvider), model: String(revision.embeddingModel) };
    for (let start = Number(revision.indexedCount ?? 0); start < chunks.length; start += PAGE_BATCH) {
      if (opts.deadlineAt && Date.now() >= opts.deadlineAt) return { ok: true, status: "processing", documentId, revisionId, duplicate: false };
      const batch = chunks.slice(start, start + PAGE_BATCH);
      const vectors = await embedCompanyKnowledge(tenantId, profile, batch, "RETRIEVAL_DOCUMENT");
      const rows = batch.map((chunk, offset) => ({ tenantId, documentId, revisionId, chunkIndex: start + offset, text: chunk, embedding: vectors[offset], contentHash: digest(chunk) }));
      check(await db.from("CompanyKnowledgeChunk").upsert(rows, { onConflict: "revisionId,chunkIndex", ignoreDuplicates: true }));
      const indexedCount = Math.min(chunks.length, start + batch.length);
      check(await db.from("CompanyKnowledgeRevision").update({ indexedCount, chunkCount: chunks.length, updatedAt: new Date().toISOString() }).eq("tenantId", tenantId).eq("id", revisionId));
      if (revision.reindexJobId) await db.from("CompanyKnowledgeReindex").update({ updatedAt: new Date().toISOString() }).eq("tenantId", tenantId).eq("id", String(revision.reindexJobId));
    }
    if (opts.deferActivation || revision.reindexJobId) return { ok: true, status: "indexed", documentId, revisionId, duplicate: false };
    const activated = check(await db.rpc("activate_company_knowledge_revision", { p_tenant: tenantId, p_document: documentId, p_revision: revisionId })) as { ok: boolean; reason?: string; documentId?: string };
    if (!activated.ok) {
      if (activated.reason === "duplicate" && activated.documentId) {
        await discardStagedRevision(tenantId, documentId, revisionId, path, Boolean(opts.createdDocument));
        return { ok: true, documentId: activated.documentId, duplicate: true };
      }
      throw new Error("Indexing is incomplete. The previous active revision remains available; retry indexing to finish this revision.");
    }
    return { ok: true, documentId, revisionId, duplicate: false };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Knowledge indexing failed.";
    await db.from("CompanyKnowledgeRevision").update({ status: "failed", error: message.slice(0, 500), updatedAt: new Date().toISOString() }).eq("tenantId", tenantId).eq("id", revisionId);
    await db.from("CompanyKnowledgeDocument").update({ status: opts.createdDocument ? "failed" : "ready", updatedAt: new Date().toISOString() }).eq("tenantId", tenantId).eq("id", documentId).is("activeRevisionId", null);
    throw error;
  }
}

export async function completeKnowledgeUpload(tenantId: string, documentId: string, revisionId: string) {
  const db = getSupabaseServiceRole();
  const doc = check(await db.from("CompanyKnowledgeDocument").select("id,sourceKind,activeRevisionId").eq("tenantId", tenantId).eq("id", documentId).maybeSingle()) as { id: string; sourceKind: string; activeRevisionId: string | null } | null;
  if (!doc || doc.sourceKind !== "file") throw new Error("Knowledge file not found.");
  const revision = check(await db.from("CompanyKnowledgeRevision").select("id,storagePath,status").eq("tenantId", tenantId).eq("documentId", documentId).eq("id", revisionId).maybeSingle()) as { id: string; storagePath: string; status: string } | null;
  if (!revision) throw new Error("Knowledge revision not found.");
  const uploaded = await db.storage.from(BUCKET).download(revision.storagePath);
  if (uploaded.error || !uploaded.data) throw new Error("The file upload is not complete. Upload the selected file and try again.");
  if (revision.status === "processing") {
    await adjustCompanyFileStorageBytes(tenantId, "knowledgeBaseBytes", uploaded.data.size, 1);
  }
  return { ok: true, documentId, revisionId, createdDocument: !doc.activeRevisionId };
}

export async function removeKnowledgeDocument(tenantId: string, documentId: string) {
  await assertNoActiveKnowledgeReindex(tenantId);
  const db = getSupabaseServiceRole();
  const owned = check(await db.from("CompanyKnowledgeDocument").select("id,sourceKind").eq("tenantId", tenantId).eq("id", documentId).maybeSingle());
  if (!owned) throw new Error("Knowledge document not found.");
  check(await db.rpc("remove_company_knowledge_document", { p_tenant: tenantId, p_document: documentId }));
  const revisions = check(await db.from("CompanyKnowledgeRevision").select("storagePath").eq("tenantId", tenantId).eq("documentId", documentId)) as Array<{ storagePath: string }>;
  const paths = revisions.map((row) => row.storagePath).filter(Boolean);
  if (paths.length) await db.storage.from(BUCKET).remove(paths);
  await db.from("CompanyKnowledgeDocument").delete().eq("tenantId", tenantId).eq("id", documentId);
  if (paths.length) await recomputeCompanyStorage(tenantId).catch(() => undefined);
  return { ok: true };
}

export async function createKnowledgeDownload(tenantId: string, documentId: string) {
  const db = getSupabaseServiceRole();
  const document = check(await db.from("CompanyKnowledgeDocument").select("id,activeRevisionId,sourceKind,status").eq("tenantId", tenantId).eq("id", documentId).maybeSingle()) as { id: string; activeRevisionId: string | null; sourceKind: string; status: string } | null;
  if (!document || document.sourceKind !== "file" || !document.activeRevisionId || document.status !== "ready") throw new Error("Knowledge file is not available.");
  const revision = check(await db.from("CompanyKnowledgeRevision").select("storagePath,filename").eq("tenantId", tenantId).eq("id", document.activeRevisionId).maybeSingle()) as { storagePath: string; filename: string } | null;
  if (!revision?.storagePath) throw new Error("Knowledge file is not available.");
  const signed = check(await db.storage.from(BUCKET).createSignedUrl(revision.storagePath, 120, { download: revision.filename }));
  if (!signed) throw new Error("Knowledge file is not available.");
  return signed.signedUrl;
}
