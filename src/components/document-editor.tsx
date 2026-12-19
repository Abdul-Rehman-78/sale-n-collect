"use client";

import { useEffect, useState } from "react";
import { DocumentEditorForm, type DocumentEditorProps } from "@/components/document-editor-form";
import { useDeferredEditorLookups } from "@/components/document-editor/use-deferred-editor-lookups";
import { DOCUMENT_META } from "@/lib/nav";
import type { PartyRecord } from "@/actions/parties";

function DocumentEditorSkeleton() {
  return (
    <div className="flex flex-col gap-4">
      <div className="h-6 w-40 animate-pulse rounded bg-muted" />
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="h-14 animate-pulse rounded-lg bg-muted" />
        ))}
      </div>
      <div className="h-40 animate-pulse rounded-xl bg-muted" />
    </div>
  );
}

export function DocumentEditor(props: DocumentEditorProps) {
  const [mounted, setMounted] = useState(false);
  const deferred = useDeferredEditorLookups({
    enabled: Boolean(props.deferLookups),
    active: Boolean(props.deferLookups),
    fiscalize: Boolean(DOCUMENT_META[props.type]?.fiscalize),
    documentId: props.doc?.id,
    seed: {
      parties: props.parties as PartyRecord[],
      locations: props.locations,
      printTemplates: props.printTemplates,
      defaultPrintTemplateId: props.defaultPrintTemplateId,
      initialPrintTemplateId: props.initialPrintTemplateId,
      fbrEditorData: props.fbrEditorData,
    },
  });

  useEffect(() => {
    setMounted(true);
  }, []);

  if (!mounted) {
    return <DocumentEditorSkeleton />;
  }

  if (!props.deferLookups) return <DocumentEditorForm {...props} />;

  return (
    <DocumentEditorForm
      {...props}
      items={deferred.items}
      parties={deferred.parties}
      locations={deferred.locations}
      printTemplates={deferred.printTemplates}
      defaultPrintTemplateId={deferred.defaultPrintTemplateId}
      initialPrintTemplateId={deferred.initialPrintTemplateId}
      fbrEditorData={deferred.fbrEditorData}
      lookupsReady={deferred.lookupsReady}
    />
  );
}
