"use client";

import { AllowanceCard } from "./allowance-card";
import { ReceivingSection } from "./receiving-section";
import { SendingSection } from "./sending-section";
import type { OrgEmailView } from "./view-model";
import { EMAIL_OVERVIEW_GRID_CLASS } from "./workspace-layout";

export function EmailOverviewSection({ view, readOnly, managed }: { view: OrgEmailView; readOnly: boolean; managed: boolean }) {
  return (
    <>
      <AllowanceCard allowance={view.allowance} observed={view.observed} />
      <div className={EMAIL_OVERVIEW_GRID_CLASS}>
        <SendingSection view={view} readOnly={readOnly} managed={managed} />
        <ReceivingSection view={view} readOnly={readOnly} managed={managed} />
      </div>
    </>
  );
}
