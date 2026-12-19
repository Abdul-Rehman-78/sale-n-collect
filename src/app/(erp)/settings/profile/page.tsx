import { getProfilePageData } from "@/actions/profile";
import { ProfileSettingsForm } from "@/components/profile-settings-form";
import { SidebarLayoutCard } from "@/components/sidebar-layout-card";
import { isPasswordChangeRequired } from "@/lib/password-change-gate";

export default async function ProfileSettingsPage() {
  const profile = await getProfilePageData();
  // Read the real flag, not the ?required query param. The param stays in the URL after a
  // successful change, so keying the banner to it left the message on screen.
  const passwordChangeRequired = await isPasswordChangeRequired(profile.id);

  return (
    <div>
      {passwordChangeRequired ? (
        <p
          role="status"
          className="mb-4 rounded-[var(--radius-card)] border border-[var(--color-border-subtle)] bg-card px-4 py-3 text-sm"
        >
          Set a new password to continue. Your admin gave you a temporary password.
        </p>
      ) : null}
      <ProfileSettingsForm
        userId={profile.id}
        name={profile.name}
        email={profile.email}
        role={profile.role}
        phone={profile.phone}
        phoneLinked={profile.phoneLinked}
        avatarStyle={profile.avatarStyle}
        hasPassword={profile.hasPassword}
        passwordChangeRequired={passwordChangeRequired}
        leftFooter={<SidebarLayoutCard />}
      />
    </div>
  );
}
