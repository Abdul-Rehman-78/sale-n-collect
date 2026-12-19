import { redirect } from "next/navigation";

export default function LegacyDocumentSettingsPage() {
  redirect("/settings/company?tab=accounting#document-rules");
}
