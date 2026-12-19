"use client";

import { toast } from "sonner";

export function CheckFbrRegistrationLink({ cnic, className }: { cnic: string; className?: string }) {
  return (
    <a
      href="https://iris.fbr.gov.pk/#verifications"
      target="_blank"
      rel="noopener noreferrer"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(cnic.replace(/\D/g, ""));
          toast.success("CNIC copied — paste it on the FBR page");
        } catch {
          toast.error("Couldn't copy the CNIC");
        }
      }}
      className={className}
    >
      Check FBR registration
    </a>
  );
}
