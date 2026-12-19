import "server-only";

const GRAPH_API_BASE = "https://graph.facebook.com/v21.0";

type FetchImpl = typeof fetch;

export type UploadWhatsAppDocumentResult =
  | { ok: true; mediaId: string }
  | { ok: false; message: string; code?: number };

function readCredentials(): { accessToken: string; phoneNumberId: string } | null {
  const accessToken = process.env.WHATSAPP_ACCESS_TOKEN?.trim();
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID?.trim();
  if (!accessToken || !phoneNumberId) {
    return null;
  }
  return { accessToken, phoneNumberId };
}

function safePdfFilename(name: string | undefined): string {
  const cleaned = (name ?? "document.pdf").replace(/[^\w.\- ()]+/g, "").trim() || "document.pdf";
  return cleaned.toLowerCase().endsWith(".pdf") ? cleaned : `${cleaned}.pdf`;
}

/** Upload a PDF to the WhatsApp Cloud API media endpoint (not cached between sends). */
export async function uploadWhatsAppDocument(
  pdf: Buffer,
  options?: {
    accessToken?: string;
    phoneNumberId?: string;
    filename?: string;
    fetchImpl?: FetchImpl;
  },
): Promise<UploadWhatsAppDocumentResult> {
  if (!pdf.length) {
    return { ok: false, message: "PDF attachment is empty." };
  }

  const credentials =
    options?.accessToken && options?.phoneNumberId
      ? { accessToken: options.accessToken, phoneNumberId: options.phoneNumberId }
      : readCredentials();
  if (!credentials) {
    return { ok: false, message: "WhatsApp is not configured." };
  }

  const filename = safePdfFilename(options?.filename);
  const form = new FormData();
  form.append("messaging_product", "whatsapp");
  form.append("type", "application/pdf");
  form.append(
    "file",
    new Blob([Uint8Array.from(pdf)], { type: "application/pdf" }),
    filename,
  );

  const fetchImpl = options?.fetchImpl ?? fetch;

  try {
    const response = await fetchImpl(
      `${GRAPH_API_BASE}/${credentials.phoneNumberId}/media`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${credentials.accessToken}`,
        },
        body: form,
      },
    );

    let body: { id?: string; error?: { code?: number; message?: string } } = {};
    try {
      body = (await response.json()) as typeof body;
    } catch {
      body = {};
    }

    if (!response.ok || body.error || !body.id) {
      const code = body.error?.code ?? response.status;
      console.warn(
        JSON.stringify({ event: "whatsapp_media_upload_failed", kind: "document_pdf", code }),
      );
      return {
        ok: false,
        message: "WhatsApp PDF upload failed.",
        code: typeof code === "number" ? code : undefined,
      };
    }

    return { ok: true, mediaId: body.id };
  } catch {
    console.warn(
      JSON.stringify({ event: "whatsapp_media_upload_failed", kind: "document_pdf", code: "exception" }),
    );
    return { ok: false, message: "WhatsApp PDF upload failed." };
  }
}
