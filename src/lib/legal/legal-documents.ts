import type { LegalDocumentsByLocale } from "@/lib/legal/legal-types";
import { PRIVACY_EN, PRIVACY_UR, PRIVACY_UR_AR } from "@/lib/legal/privacy-content";
import { TERMS_EN, TERMS_UR, TERMS_UR_AR } from "@/lib/legal/terms-content";

export const LEGAL_DOCUMENTS: Record<"terms" | "privacy", LegalDocumentsByLocale> = {
  terms: { en: TERMS_EN, ur: TERMS_UR, "ur-ar": TERMS_UR_AR },
  privacy: { en: PRIVACY_EN, ur: PRIVACY_UR, "ur-ar": PRIVACY_UR_AR },
};
