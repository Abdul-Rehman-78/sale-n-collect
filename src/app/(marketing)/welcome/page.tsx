import type { Metadata } from "next";
import { LandingPage } from "@/components/landing/landing-page";
import { getSiteUrl } from "@/lib/site";

const LANDING_DESCRIPTION =
  "JadeedX ERP runs sales, purchases, stock and payroll for Pakistani businesses, with FBR Digital Invoicing, WhatsApp and email automation, and an AI assistant built in.";

export const metadata: Metadata = {
  title: { absolute: "JadeedX ERP" },
  description: LANDING_DESCRIPTION,
  alternates: {
    canonical: `${getSiteUrl()}/`,
  },
  robots: {
    index: true,
    follow: true,
  },
  openGraph: {
    title: "JadeedX ERP",
    description: LANDING_DESCRIPTION,
  },
};

export default function WelcomePage() {
  return <LandingPage />;
}
