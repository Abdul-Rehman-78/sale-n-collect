import type { Metadata } from "next";
import { LandingPage } from "@/components/landing/landing-page";
import { getSiteUrl } from "@/lib/site";

const LANDING_DESCRIPTION =
  "Amekit Sales and Collect runs sales, purchases, stock and payroll for Pakistani businesses, with FBR Digital Invoicing and email automation, and an AI assistant built in.";

export const metadata: Metadata = {
  title: { absolute: "Amekit Sales and Collect" },
  description: LANDING_DESCRIPTION,
  alternates: {
    canonical: `${getSiteUrl()}/`,
  },
  robots: {
    index: true,
    follow: true,
  },
  openGraph: {
    title: "Amekit Sales and Collect",
    description: LANDING_DESCRIPTION,
  },
};

export default function WelcomePage() {
  return <LandingPage />;
}
