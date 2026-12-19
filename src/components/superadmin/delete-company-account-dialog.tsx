"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { deleteCompanyAccount } from "@/actions/platform";
import { DELETE_COMPANY_CONFIRM_PHRASE } from "@/lib/superadmin/delete-company-account";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  tenantId: string;
  companyName: string;
  onDeleted: () => void;
};

export function DeleteCompanyAccountDialog({
  open,
  onOpenChange,
  tenantId,
  companyName,
  onDeleted,
}: Props) {
  const [step, setStep] = useState<1 | 2>(1);
  const [phrase, setPhrase] = useState("");
  const [pending, start] = useTransition();

  function reset() {
    setStep(1);
    setPhrase("");
  }

  function handleOpenChange(next: boolean) {
    if (pending) return;
    if (!next) reset();
    onOpenChange(next);
  }

  const phraseOk = phrase.trim().toLowerCase() === DELETE_COMPANY_CONFIRM_PHRASE;

  function submitDelete() {
    if (!phraseOk) return;
    start(async () => {
      const result = await deleteCompanyAccount(tenantId, phrase);
      if (!result.ok) {
        toast.error(result.message);
        return;
      }
      toast.success(`${companyName} was permanently deleted.`);
      reset();
      onOpenChange(false);
      onDeleted();
    });
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="sm:max-w-md" showCloseButton={!pending}>
        {step === 1 ? (
          <>
            <DialogHeader>
              <DialogTitle>Delete company account?</DialogTitle>
              <DialogDescription className="space-y-2 text-pretty">
                <span className="block font-medium text-foreground">{companyName}</span>
                This permanently removes the company, all users, documents, and settings. This cannot be undone.
                Deactivate is reversible if you only need to block sign-in.
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => handleOpenChange(false)} disabled={pending}>
                Cancel
              </Button>
              <Button type="button" variant="destructive" onClick={() => setStep(2)} disabled={pending}>
                Continue
              </Button>
            </DialogFooter>
          </>
        ) : (
          <>
            <DialogHeader>
              <DialogTitle>Confirm deletion</DialogTitle>
              <DialogDescription className="text-pretty">
                Type <span className="font-mono font-medium text-foreground">{DELETE_COMPANY_CONFIRM_PHRASE}</span>{" "}
                below to delete <span className="font-medium text-foreground">{companyName}</span>.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-2 py-1">
              <Label htmlFor="delete-company-phrase">Confirmation</Label>
              <Input
                id="delete-company-phrase"
                value={phrase}
                onChange={(e) => setPhrase(e.target.value)}
                placeholder={DELETE_COMPANY_CONFIRM_PHRASE}
                autoComplete="off"
                disabled={pending}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && phraseOk) submitDelete();
                }}
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setStep(1)} disabled={pending}>
                Back
              </Button>
              <Button
                type="button"
                variant="destructive"
                disabled={pending || !phraseOk}
                onClick={submitDelete}
              >
                {pending ? "Deleting…" : "Delete permanently"}
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
