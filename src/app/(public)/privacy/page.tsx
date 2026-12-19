import type { Metadata } from "next";
import { LegalDocumentView } from "@/components/legal/legal-document-view";

export const metadata: Metadata = {
  title: "Privacy Policy",
  description: "How JadeedX ERP collects, uses, and protects your business data.",
};

export default function PrivacyPage() {
  return <LegalDocumentView doc="privacy" />;
}
