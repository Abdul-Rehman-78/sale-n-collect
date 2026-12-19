import { requireSuperadmin } from "@/lib/auth/session";
import {
  getMasterTemplateDetails,
  getSuperadminCompanyTemplateMatrix,
  getTemplateAssignmentCounts,
  getTemplateCompanyAssignments,
  getTemplatePreview,
  getTenantTemplateDetailForSuperadmin,
  getWhatsAppTemplateApprovals,
  listSuperadminTemplateOrganizations,
} from "@/actions/superadmin-template-test";
import { TEMPLATE_CATALOG, type TemplateId, type TemplatePreviewSample } from "@/lib/superadmin/template-catalog-list";
import type { TemplateDraftDefinition } from "@/lib/superadmin/template-draft";
import { loadWhatsAppTemplateSnapshot } from "@/lib/whatsapp/template-sync";
import { listCompanyWhatsAppAccounts, listWhatsAppTemplateAccountLinks } from "@/lib/whatsapp/template-account-links";
import { meterRoute } from "@/lib/cpu-meter";

export const dynamic = "force-dynamic";

async function handlePOST(request: Request) {
  await requireSuperadmin();
  try {
    const input = await request.json();
    const kind = input?.kind;
    if (kind === "organizations") return Response.json(await listSuperadminTemplateOrganizations(), { headers: { "Cache-Control": "no-store" } });
    if (kind === "whatsapp-accounts") {
      const [accounts, links] = await Promise.all([listCompanyWhatsAppAccounts(), listWhatsAppTemplateAccountLinks()]);
      return Response.json({ accounts, links }, { headers: { "Cache-Control": "no-store" } });
    }
    if (kind === "whatsapp-sync") {
      const tenantId = typeof input.tenantId === "string" ? input.tenantId.trim() : "";
      if (tenantId.length > 200) return Response.json({ error: "Invalid company." }, { status: 400 });
      return Response.json(await loadWhatsAppTemplateSnapshot(tenantId, input.force === true), { headers: { "Cache-Control": "no-store" } });
    }
    if (kind === "approvals") return Response.json(await getWhatsAppTemplateApprovals(), { headers: { "Cache-Control": "no-store" } });
    const id = input?.templateId as TemplateId;
    if (!TEMPLATE_CATALOG.some((item) => item.id === id)) return Response.json({ error: "Unknown template." }, { status: 400 });
    const tenantId = typeof input.tenantId === "string" ? input.tenantId.trim() : "";
    if (tenantId.length > 200) return Response.json({ error: "Invalid company." }, { status: 400 });
    let data: unknown;
    switch (kind) {
      case "selected": {
        const [master, detail, previewResult] = await Promise.all([
          getMasterTemplateDetails(id),
          tenantId ? getTenantTemplateDetailForSuperadmin({ tenantId, templateId: id }) : null,
          getTemplatePreview(id, input.sample as TemplatePreviewSample, tenantId || null).then((preview) => ({ preview, previewFailed: false })).catch(() => ({ preview: null, previewFailed: true })),
        ]);
        data = { master, detail, ...previewResult };
        break;
      }
      case "preview":
        data = await getTemplatePreview(id, input.sample as TemplatePreviewSample, tenantId || null, input.draft as TemplateDraftDefinition | undefined);
        break;
      case "counts": data = await getTemplateAssignmentCounts(id); break;
      case "assignments": data = await getTemplateCompanyAssignments(id); break;
      case "matrix":
        if (!tenantId) return Response.json({ error: "Company is required." }, { status: 400 });
        data = await getSuperadminCompanyTemplateMatrix(tenantId);
        break;
      default: return Response.json({ error: "Unknown request." }, { status: 400 });
    }
    return Response.json(data, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return Response.json({ error: "Could not load template data." }, { status: 500, headers: { "Cache-Control": "no-store" } });
  }
}

export const POST = meterRoute("api:superadmin/templates/read POST", handlePOST);
