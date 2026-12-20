"use client";

import Image from "next/image";
import { AppLink as Link } from "@/components/loading/app-link";
import { AUTH_LOGOS } from "@/components/auth-invoice-artwork";
import { GetAccessForm } from "@/components/get-access-form";
import { LANDING_DEMO_HREF } from "@/components/landing/landing-content";
import { useAuthFlow } from "@/lib/i18n/use-auth-flow";

/** Body of the "Get access" page: join an existing company or bring a new one onto Amekit Sales and Collect. */
export function GetAccessPanel({ desktopMinimal = false }: { desktopMinimal?: boolean }) {
  const { copy } = useAuthFlow();
  const a = copy.access;

  return (
    <div className="auth-form">
      {desktopMinimal ? (
        <div className="auth-minimal-card-head">
          <Link href="/" className="auth-minimal-logo" aria-label={copy.brand.homeLabel}>
            <Image src={AUTH_LOGOS.cube} alt="" width={56} height={56} unoptimized priority />
          </Link>
          <h1 className="auth-minimal-heading">{a.minimalHeading}</h1>
        </div>
      ) : null}

      <div className="auth-form-header">
        <h1 className="auth-heading">{a.title}</h1>
        <p className="auth-description">{a.subtitle}</p>
      </div>

      <div className="auth-access-stack flex flex-col gap-4">
        <section className="auth-access-card" aria-labelledby="access-existing">
          <h2 id="access-existing">{a.existingTitle}</h2>
          <p>{a.existingDescription}</p>
          <GetAccessForm />
          {desktopMinimal ? (
            <Link href="/login" className="auth-minimal-outline-btn">
              {copy.switchLinks.signIn}
            </Link>
          ) : null}
          <p className="auth-access-card-note">
            {a.noInvitePrefix} <strong>{a.settingsUsers}</strong>.
          </p>
        </section>

        {desktopMinimal ? (
          <div className="auth-minimal-divider">{a.minimalOrNewCompany}</div>
        ) : null}

        <section className="auth-access-card" aria-labelledby="access-new">
          <h2 id="access-new">{a.newTitle}</h2>
          <p>{a.newDescription}</p>
          {desktopMinimal ? (
            <a
              href={LANDING_DEMO_HREF}
              target="_blank"
              rel="noopener noreferrer"
              className="auth-minimal-wa-btn"
            >
              <span className="auth-minimal-wa-icon" aria-hidden="true">
                <Image src={AUTH_LOGOS.whatsappMono} alt="" width={25} height={25} unoptimized />
              </span>
              {a.minimalWhatsappOnboarding}
            </a>
          ) : null}
          <a
            href={LANDING_DEMO_HREF}
            target="_blank"
            rel="noopener noreferrer"
            className={
              desktopMinimal
                ? "auth-secondary-btn auth-whatsapp-btn auth-legacy-only"
                : "auth-secondary-btn auth-whatsapp-btn"
            }
          >
            <span className="auth-wa-glyph" aria-hidden="true">
              <Image src={AUTH_LOGOS.whatsappMono} alt="" width={26} height={26} unoptimized />
            </span>
            {a.whatsappCta}
          </a>
        </section>
      </div>
    </div>
  );
}
