import { redirect } from "next/navigation";

// WhatsApp Billing is removed from the ERP for now.
export default function WhatsAppBillingPage() {
  redirect("/collections");
}
