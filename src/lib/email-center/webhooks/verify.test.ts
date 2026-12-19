import { Webhook } from "svix";
import { describe, expect, it } from "vitest";
import { EmailWebhookVerificationError, verifySvixWebhook } from "./verify";

const SECRET = `whsec_${Buffer.from("resend-send-test-secret-material").toString("base64")}`;
const OTHER_SECRET = `whsec_${Buffer.from("some-other-tenant-secret-material").toString("base64")}`;
const BODY = JSON.stringify({ type: "email.delivered", created_at: "2026-11-07T10:00:00.000Z", data: { email_id: "re_1" } });

function signedHeaders(body: string, secret = SECRET, msgId = "msg_test_1") {
  const timestamp = new Date();
  const signature = new Webhook(secret).sign(msgId, timestamp, body);
  return {
    "svix-id": msgId,
    "svix-timestamp": String(Math.floor(timestamp.getTime() / 1000)),
    "svix-signature": signature,
  };
}

function codeOf(fn: () => unknown): string | null {
  try {
    fn();
    return null;
  } catch (err) {
    return err instanceof EmailWebhookVerificationError ? err.code : "unexpected";
  }
}

describe("verifySvixWebhook", () => {
  it("accepts a correctly signed payload and returns the parsed body with the svix id", () => {
    const result = verifySvixWebhook(BODY, signedHeaders(BODY), SECRET);
    expect(result.svixId).toBe("msg_test_1");
    expect(result.payload).toEqual(JSON.parse(BODY));
  });

  it("accepts headers supplied as a Fetch Headers object", () => {
    const headers = new Headers(signedHeaders(BODY));
    expect(verifySvixWebhook(BODY, headers, SECRET).svixId).toBe("msg_test_1");
  });

  it("accepts header names in any case in a plain record", () => {
    const upper = Object.fromEntries(
      Object.entries(signedHeaders(BODY)).map(([k, v]) => [k.toUpperCase(), v]),
    );
    expect(verifySvixWebhook(BODY, upper, SECRET).svixId).toBe("msg_test_1");
  });

  it("rejects a signature made with a different secret", () => {
    const headers = signedHeaders(BODY, OTHER_SECRET);
    expect(codeOf(() => verifySvixWebhook(BODY, headers, SECRET))).toBe("invalid_signature");
  });

  it("rejects a tampered body", () => {
    const headers = signedHeaders(BODY);
    const tampered = BODY.replace("email.delivered", "email.opened");
    expect(codeOf(() => verifySvixWebhook(tampered, headers, SECRET))).toBe("invalid_signature");
  });

  it.each(["svix-id", "svix-timestamp", "svix-signature"])("rejects a missing %s header", (name) => {
    const headers: Record<string, string> = { ...signedHeaders(BODY) };
    delete headers[name];
    expect(codeOf(() => verifySvixWebhook(BODY, headers, SECRET))).toBe("missing_headers");
  });

  it("rejects a secret without the whsec_ prefix", () => {
    expect(codeOf(() => verifySvixWebhook(BODY, signedHeaders(BODY), "plain-secret"))).toBe("invalid_secret");
  });

  it("never echoes the secret or the signature in the error message", () => {
    const headers = signedHeaders(BODY, OTHER_SECRET);
    try {
      verifySvixWebhook(BODY, headers, SECRET);
      throw new Error("expected failure");
    } catch (err) {
      const message = (err as Error).message;
      expect(message).not.toContain(SECRET);
      expect(message).not.toContain(headers["svix-signature"]);
    }
  });
});
