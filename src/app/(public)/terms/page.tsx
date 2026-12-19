import type { Metadata } from "next";
import { LegalDocumentView } from "@/components/legal/legal-document-view";

export const metadata: Metadata = {
  title: "Terms & Conditions",
  description: "Terms of use for JadeedX ERP, the FBR-compliant invoicing platform for Pakistani SMEs.",
};

export default function TermsPage() {
  return <LegalDocumentView doc="terms" />;
}
