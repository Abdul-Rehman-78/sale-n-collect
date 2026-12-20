import type { Metadata } from "next";
import { LegalDocumentView } from "@/components/legal/legal-document-view";

export const metadata: Metadata = {
  title: "Privacy Policy",
  description: "How Amekit Sales and Collect collects, uses, and protects your business data.",
};

export default function PrivacyPage() {
  return <LegalDocumentView doc="privacy" />;
}
