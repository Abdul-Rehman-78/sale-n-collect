import { getProfilePageData } from "@/actions/profile";
import { ProfileSettingsForm } from "@/components/profile-settings-form";

export default async function SuperadminProfilePage() {
  const profile = await getProfilePageData();

  return (
    <div>
      <ProfileSettingsForm
        userId={profile.id}
        name={profile.name}
        email={profile.email}
        role={profile.role}
        phone={profile.phone}
        phoneLinked={profile.phoneLinked}
        avatarStyle={profile.avatarStyle}
        hasPassword={profile.hasPassword}
      />
    </div>
  );
}
