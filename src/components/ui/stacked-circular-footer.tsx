"use client";

import { AppLink as Link } from "@/components/loading/app-link";
import { useI18n } from "@/components/language-provider";
import { Globe, Mail, Phone } from "lucide-react";
import { MARKETING_EMAIL, MARKETING_WHATSAPP } from "@/components/marketing/marketing-contact-link";

const SUPPORT_EMAIL = MARKETING_EMAIL;
const SUPPORT_PHONE_TEL = "+923392003691";
const SUPPORT_WHATSAPP = MARKETING_WHATSAPP;
const WEBSITE = "https://salesandcollect.com";

function WhatsAppIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden className="marketing-footer-whatsapp-icon">
      <path
        fill="var(--m-on-forest)"
        d="M12.04 2C6.58 2 2.13 6.45 2.13 11.91c0 1.75.46 3.45 1.32 4.95L2.05 22l5.25-1.38A9.82 9.82 0 0 0 12.04 21.83c5.46 0 9.91-4.45 9.91-9.91 0-2.65-1.03-5.14-2.9-7.01A9.82 9.82 0 0 0 12.04 2Z"
      />
      <path
        fill="var(--m-forest)"
        d="M8.53 7.33c-.16 0-.43.06-.66.31-.22.25-.87.86-.87 2.07s.89 2.39 1 2.56c.14.17 1.76 2.67 4.25 3.73.59.27 1.05.42 1.41.53.59.19 1.13.16 1.56.1.48-.07 1.46-.6 1.67-1.18.21-.58.21-1.07.15-1.18-.06-.1-.22-.16-.47-.27-.25-.14-1.47-.74-1.69-.82-.23-.08-.37-.12-.56.12-.16.25-.64.81-.78.97-.15.17-.29.19-.53.07-.26-.13-1.06-.39-2-.99-.74-.66-1.23-1.47-1.38-1.72-.12-.24-.01-.39.11-.5.11-.11.27-.29.37-.44.1-.14.14-.27.22-.43.08-.17.04-.31-.02-.43-.06-.11-.56-1.35-.77-1.84-.2-.48-.4-.42-.56-.43-.14 0-.3-.01-.47-.01Z"
      />
    </svg>
  );
}

export function StackedCircularFooter() {
  const { t } = useI18n();
  const year = new Date().getFullYear();

  const nav = [
    { label: t("landing.nav.product"), href: "#product" },
    { label: t("landing.nav.fbr"), href: "#fbr" },
    { label: t("landing.nav.assistant"), href: "#assistant" },
    { label: t("landing.nav.pricing"), href: "#pricing" },
  ];

  const icons = [
    {
      key: "whatsapp",
      label: t("landing.footer.whatsapp"),
      href: SUPPORT_WHATSAPP,
      external: true,
      icon: <WhatsAppIcon />,
    },
    {
      key: "phone",
      label: t("landing.footer.phone"),
      href: `tel:${SUPPORT_PHONE_TEL}`,
      external: false,
      icon: <Phone className="size-6" strokeWidth={1.75} aria-hidden />,
    },
    {
      key: "email",
      label: t("landing.footer.email"),
      href: `mailto:${SUPPORT_EMAIL}`,
      external: false,
      icon: <Mail className="size-6" strokeWidth={1.75} aria-hidden />,
    },
    {
      key: "website",
      label: t("landing.footer.website"),
      href: WEBSITE,
      external: true,
      icon: <Globe className="size-6" strokeWidth={1.75} aria-hidden />,
    },
  ];

  return (
    <footer className="marketing-footer">
      <div className="marketing-container marketing-footer-inner">
        <div className="marketing-footer-contact">
          <h2>{t("landing.refresh.contact")}</h2>
          <p>{t("landing.refresh.contactLead")}</p>
          <div>
            <a href={`mailto:${SUPPORT_EMAIL}`} className="marketing-focus-ring" dir="ltr">{SUPPORT_EMAIL}</a>
            <a href={`tel:${SUPPORT_PHONE_TEL}`} className="marketing-focus-ring" dir="ltr">{t("landing.refresh.phone")}</a>
          </div>
        </div>
        <nav className="marketing-footer-nav" aria-label={t("landing.footer.navLabel")}>
          {nav.map((item) => (
            <a key={item.href} href={item.href} className="marketing-focus-ring marketing-footer-nav-link">
              {item.label}
            </a>
          ))}
        </nav>

        <div className="marketing-footer-social">
          {icons.map((item) => (
            <a
              key={item.key}
              href={item.href}
              className={
                item.key === "whatsapp"
                  ? "marketing-footer-social-link marketing-footer-social-link--whatsapp marketing-focus-ring"
                  : "marketing-footer-social-link marketing-focus-ring"
              }
              {...(item.external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
            >
              {item.icon}
              <span className="sr-only">{item.label}</span>
            </a>
          ))}
        </div>

        <div className="marketing-footer-bar">
          <p className="marketing-footer-copy">{t("landing.footer.copyright", { year })}</p>
          <div className="marketing-footer-links">
            <a href={WEBSITE} className="marketing-focus-ring marketing-footer-link">
              salesandcollect.com
            </a>
            <Link href="/privacy" className="marketing-focus-ring marketing-footer-link">
              {t("landing.footer.privacy")}
            </Link>
            <Link href="/terms" className="marketing-focus-ring marketing-footer-link">
              {t("landing.footer.terms")}
            </Link>
          </div>
        </div>
      </div>
    </footer>
  );
}
