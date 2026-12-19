import { simpleParser } from "mailparser";
import {
  mailboxActor,
  assertMailboxAccess,
  mailboxDb,
  check,
} from "@/lib/mailbox/server";
import { originalMessage } from "@/lib/mailbox/providers";
import { meterRoute } from "@/lib/cpu-meter";
export const runtime = "nodejs";
async function handleGET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const actor = await mailboxActor();
    const { id } = await params;
    const r = await mailboxDb()
      .from("MailboxContent")
      .select("mailboxId,providerId")
      .eq("id", id)
      .single();
    check(r.error);
    if (!r.data) return new Response(null, { status: 404 });
    const account = await assertMailboxAccess(actor, r.data.mailboxId);
    const raw = await originalMessage(account, r.data.providerId);
    const attachment = new URL(request.url).searchParams.get("attachment");
    const headers = {
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    };
    if (attachment !== null) {
      const index = Number(attachment);
      if (!Number.isInteger(index) || index < 0)
        return new Response(null, { status: 400 });
      const part = (await simpleParser(raw)).attachments[index];
      if (!part) return new Response(null, { status: 404 });
      return new Response(new Uint8Array(part.content), {
        headers: {
          ...headers,
          "Content-Type": "application/octet-stream",
          "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(part.filename ?? "attachment")}`,
        },
      });
    }
    return new Response(new Uint8Array(raw), {
      headers: {
        ...headers,
        "Content-Type": "message/rfc822",
        "Content-Disposition": 'attachment; filename="message.eml"',
      },
    });
  } catch {
    return new Response("Message unavailable", {
      status: 403,
      headers: { "Cache-Control": "no-store" },
    });
  }
}

export const GET = meterRoute("api:mailbox/message/[id] GET", handleGET);
