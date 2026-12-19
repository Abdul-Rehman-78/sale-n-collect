import { generateKeyPairSync, createVerify } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { createInboxRealtimeToken, type Context } from "./server";

describe("WhatsApp inbox realtime token", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("mints a 5-minute receive-only token scoped to the user, tenant, and company number", () => {
    const { privateKey, publicKey } = generateKeyPairSync("ec", {
      namedCurve: "prime256v1",
    });
    const privatePem = privateKey.export({ type: "pkcs8", format: "pem" }).toString();
    vi.stubEnv("SUPABASE_INBOX_REALTIME_ES256_PRIVATE_KEY", privatePem);
    vi.stubEnv("SUPABASE_INBOX_REALTIME_ES256_KID", "test-inbox-key");
    vi.stubEnv("SUPABASE_URL", "https://project.supabase.co");

    const context = {
      user: { id: "user-42" },
      tenant: "tenant-7",
      row: { phoneNumberId: "phone-3" },
    } as Context;
    const issuedAt = 1_800_000_000_000;
    const token = createInboxRealtimeToken(context, issuedAt);
    const [headerPart, claimsPart, signaturePart] = token.split(".");
    const header = JSON.parse(Buffer.from(headerPart, "base64url").toString());
    const claims = JSON.parse(Buffer.from(claimsPart, "base64url").toString());
    const verifier = createVerify("SHA256");
    verifier.update(`${headerPart}.${claimsPart}`);
    verifier.end();

    expect(header).toMatchObject({ alg: "ES256", typ: "JWT", kid: "test-inbox-key" });
    expect(claims).toMatchObject({
      iss: "https://project.supabase.co/auth/v1",
      aud: "authenticated",
      sub: "user-42",
      role: "whatsapp_inbox_realtime",
      inbox_tenant: "tenant-7",
      inbox_phone: "phone-3",
      inbox_tenant_topic: Buffer.from("tenant-7").toString("hex"),
      inbox_phone_topic: Buffer.from("phone-3").toString("hex"),
      inbox_can_view: true,
      iat: issuedAt / 1000,
      exp: issuedAt / 1000 + 300,
    });
    expect(
      verifier.verify(
        { key: publicKey, dsaEncoding: "ieee-p1363" },
        Buffer.from(signaturePart, "base64url"),
      ),
    ).toBe(true);
  });

  it.each([
    ["line breaks stripped (as stored in Vercel production)", (pem: string) => pem.replace(/\r?\n/g, "")],
    ["line breaks replaced by spaces", (pem: string) => pem.trim().replace(/\r?\n/g, " ")],
    ["literal \\n sequences", (pem: string) => pem.trim().replace(/\r?\n/g, "\\n")],
    ["CRLF line endings", (pem: string) => pem.replace(/\n/g, "\r\n")],
  ])("signs with a PEM whose newlines were mangled: %s", (_label, mangle) => {
    const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
    const privatePem = privateKey.export({ type: "pkcs8", format: "pem" }).toString();
    vi.stubEnv("SUPABASE_INBOX_REALTIME_ES256_PRIVATE_KEY", mangle(privatePem));
    vi.stubEnv("SUPABASE_INBOX_REALTIME_ES256_KID", "test-inbox-key");
    vi.stubEnv("SUPABASE_URL", "https://project.supabase.co");

    const token = createInboxRealtimeToken({
      user: { id: "user-42" }, tenant: "tenant-7", row: { phoneNumberId: "phone-3" },
    } as Context);
    const [headerPart, claimsPart, signaturePart] = token.split(".");
    const verifier = createVerify("SHA256");
    verifier.update(`${headerPart}.${claimsPart}`);
    verifier.end();
    expect(
      verifier.verify({ key: publicKey, dsaEncoding: "ieee-p1363" }, Buffer.from(signaturePart, "base64url")),
    ).toBe(true);
  });

  it("rejects a non-P-256 signing key", () => {
    const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
    vi.stubEnv("SUPABASE_INBOX_REALTIME_ES256_PRIVATE_KEY", privateKey.export({ type: "pkcs8", format: "pem" }).toString());
    vi.stubEnv("SUPABASE_INBOX_REALTIME_ES256_KID", "test-inbox-key");
    vi.stubEnv("SUPABASE_URL", "https://project.supabase.co");

    expect(() => createInboxRealtimeToken({
      user: { id: "user-42" }, tenant: "tenant-7", row: { phoneNumberId: "phone-3" },
    } as Context)).toThrow(/P-256/);
  });

  it("reports missing realtime signing configuration clearly", () => {
    vi.stubEnv("SUPABASE_INBOX_REALTIME_ES256_PRIVATE_KEY", "");
    vi.stubEnv("SUPABASE_INBOX_REALTIME_ES256_KID", "");
    expect(() => createInboxRealtimeToken({
      user: { id: "user-42" }, tenant: "tenant-7", row: { phoneNumberId: "phone-3" },
    } as Context)).toThrow(/signing is not configured/i);
  });
});
