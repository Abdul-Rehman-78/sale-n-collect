import { LanguageSettingsPage } from "@/components/language-settings-page";
import { getAppSettingCached, SIDEBAR_LOGO_KEY } from "@/lib/app-settings";
import { resolveCompanyForSession } from "@/lib/company-context";
import { requireSession } from "@/lib/auth/session";
import { normalizeRegionPrefs } from "@/lib/region-format";
import { getUserProfile } from "@/lib/user-profile";

export default async function LanguageSettingsRoute() {
  const session = await requireSession();
  const [profile, company, logo] = await Promise.all([
    getUserProfile(session.id),
    resolveCompanyForSession(),
    getAppSettingCached(SIDEBAR_LOGO_KEY),
  ]);
  return (
    <LanguageSettingsPage
      initialRegion={normalizeRegionPrefs(profile.regionPrefs)}
      companyName={company?.name || "FBR ERP"}
      companyLogoUrl={logo?.trim() || null}
    />
  );
}
