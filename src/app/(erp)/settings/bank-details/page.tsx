import { redirect } from "next/navigation";

export default function BankDetailsSettingsRedirectPage() {
  redirect("/settings/company#bank-details");
}
