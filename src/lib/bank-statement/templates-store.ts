import "server-only";
import { listPlatformTemplates, resolveEffectiveTemplate } from "@/lib/templates/service";
import {
  BANK_STATEMENT_TEMPLATE_CATEGORY,
  parseTemplateDefinition,
  type BankStatementTemplateDefinition,
} from "@/lib/bank-statement/template";

export type CompanyBankTemplate = {
  id: string;
  name: string;
  isDefault: boolean;
  definition: BankStatementTemplateDefinition;
};

/**
 * Bank statement templates this company may use: the ones superadmin granted to it, with the
 * company's own override applied. A company never sees another company's grants.
 */
export async function loadCompanyBankTemplates(tenantId: string): Promise<CompanyBankTemplate[]> {
  const all = await listPlatformTemplates({ channel: "invoice", module: "collections" });
  const bank = all.filter((template) => template.category === BANK_STATEMENT_TEMPLATE_CATEGORY);
  const out: CompanyBankTemplate[] = [];
  for (const template of bank) {
    const resolved = await resolveEffectiveTemplate(tenantId, template.id);
    if (!resolved?.granted) continue;
    out.push({
      id: template.id,
      name: template.name,
      isDefault: resolved.isDefault,
      definition: parseTemplateDefinition(resolved.effectiveDefinition),
    });
  }
  return out;
}
