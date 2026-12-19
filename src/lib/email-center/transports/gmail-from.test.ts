import { describe, expect, it } from "vitest";

import { createGatewayTransports } from "./index";

type Captured = { url: string; init: RequestInit };

/** Records each Gmail API call and answers 200 with a Gmail message id. No network. */
function recordingTransports() {
  const calls: Captured[] = [];
  const fetchImpl = (async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), init: init ?? {} });
    return new Response(JSON.stringify({ id: "gmail-msg-1" }), { status: 200 });
  }) as typeof fetch;
  const transports = createGatewayTransports({ gmail: { fetchImpl } });
  return { transports, calls };
}

function rawOf(call: Captured): string {
  const body = JSON.parse(String(call.init.body)) as { raw: string };
  return Buffer.from(body.raw, "base64url").toString("utf8");
}

const BASE = {
  replyTo: "",
  to: ["client@example.com"],
  cc: [],
  bcc: [],
  subject: "Invoice",
  html: "<p>Hi</p>",
  attachments: [],
  headers: {},
  idempotencyKey: "k1",
};

describe("gmail transport From address", () => {
  it("sends from the connected Google account, not the company sender", async () => {
    const { transports, calls } = recordingTransports();
    await transports.gmail.send({
      ...BASE,
      from: "sales@company-domain.pk",
      credentials: { transport: "gmail", source: "company", accountEmail: "owner@gmail.com", accessToken: "ya29.token" },
    });
    expect(calls).toHaveLength(1);
    expect(rawOf(calls[0])).toMatch(/^From: owner@gmail\.com\r?$/m);
    expect(rawOf(calls[0])).not.toContain("sales@company-domain.pk");
  });
});
