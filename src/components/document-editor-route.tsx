import { retryFbr } from "@/actions/documents";
import { DocumentEditor } from "@/components/document-editor";
import { NewLegacyDocument } from "@/components/document-editor/new-legacy-document";
import type { DocumentEditorProps } from "@/components/document-editor-form";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { fbrLogPhaseLabel, fbrLogResponseText } from "@/lib/fbr-audit-trail-text";
import { DOCUMENT_META } from "@/lib/nav";

export function LegacyNewDocument(props: {
  type: string;
  defaultDate: string;
  documentCaps: NonNullable<DocumentEditorProps["documentCaps"]>;
  showGrandTotalInWords: boolean;
  fiscalize: boolean;
}) {
  return <NewLegacyDocument {...props} />;
}

export function LegacyDocumentEdit({
  type,
  doc,
  fbrLogs = [],
  canDownloadFbrAuditTrail = false,
  documentCaps,
  ...props
}: DocumentEditorProps & { doc: NonNullable<DocumentEditorProps["doc"]> }) {
  const retryFbrForm =
    documentCaps?.fiscalize && (doc.fbrStatus === "failed" || doc.fbrStatus === "provisional") ? (
      <form
        action={async () => {
          "use server";
          await retryFbr(doc.id);
        }}
      >
        <Button type="submit" variant="outline">
          Retry FBR
        </Button>
      </form>
    ) : null;

  return (
    <div className="flex min-w-0 max-w-full flex-col gap-4 max-md:gap-3">
      <div className="max-md:hidden">
        <PageHeader title={DOCUMENT_META[type].title} actions={retryFbrForm} />
      </div>
      {retryFbrForm ? <div className="md:hidden [&_form]:w-full [&_button]:w-full">{retryFbrForm}</div> : null}
      <DocumentEditor
        type={type}
        doc={doc}
        fbrLogs={fbrLogs}
        canDownloadFbrAuditTrail={canDownloadFbrAuditTrail}
        documentCaps={documentCaps}
        {...props}
      />
      {fbrLogs.length > 0 && canDownloadFbrAuditTrail ? (
        <div className="rounded-xl border p-4">
          <h2 className="mb-2 font-semibold">FBR audit trail</h2>
          <ul className="flex flex-col gap-2 text-xs">
            {fbrLogs.map((log) => {
              const phase = fbrLogPhaseLabel(log);
              const responseText = fbrLogResponseText(log);
              return (
                <li key={log.id} className="rounded-lg bg-muted p-2">
                  #{log.attemptNumber} · {phase} · HTTP {log.httpStatus} · {log.submittedAt}
                  <p className="mt-1 font-medium text-muted-foreground">Request</p>
                  <pre className="scrollbar-hide max-h-32 overflow-auto whitespace-pre-wrap">{log.requestPayload}</pre>
                  <p className="mt-1 font-medium text-muted-foreground">Response</p>
                  <pre className="scrollbar-hide max-h-32 overflow-auto whitespace-pre-wrap">{responseText}</pre>
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
