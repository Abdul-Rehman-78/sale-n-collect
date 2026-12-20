import { describe, expect, it } from "vitest";
import {
  asFailureCode,
  classifyTransportError,
  EmailTransportHttpError,
  isAmbiguousTransportError,
  isRetryableFailureCode,
  redactSecrets,
} from "./errors";

function http(httpStatus: number, extra: Partial<ConstructorParameters<typeof EmailTransportHttpError>[0]> = {}) {
  return new EmailTransportHttpError({ httpStatus, message: `status ${httpStatus}`, ...extra });
}

describe("classifyTransportError (resend)", () => {
  it("maps 429 to rate limited and retryable, carrying retry-after", () => {
    expect(classifyTransportError(http(429, { retryAfterMs: 2000 }), "resend")).toMatchObject({
      code: "EMAIL_PROVIDER_RATE_LIMITED",
      retryable: true,
      retryAfterMs: 2000,
    });
  });

  it("treats a quota 429 as rate limited but not retryable", () => {
    expect(
      classifyTransportError(http(429, { providerType: "daily_quota_exceeded" }), "resend"),
    ).toMatchObject({ code: "EMAIL_PROVIDER_RATE_LIMITED", retryable: false });
  });

  it("maps 5xx and no-response failures to transport failed, retryable", () => {
    expect(classifyTransportError(http(503), "resend")).toMatchObject({
      code: "EMAIL_TRANSPORT_FAILED",
      retryable: true,
    });
    expect(classifyTransportError(http(0), "resend")).toMatchObject({
      code: "EMAIL_TRANSPORT_FAILED",
      retryable: true,
    });
    expect(classifyTransportError(new Error("socket hang up"), "resend")).toMatchObject({
      code: "EMAIL_TRANSPORT_FAILED",
      retryable: true,
    });
  });

  it("maps 401 and 403 to AUTH_REJECTED, not retryable", () => {
    expect(classifyTransportError(http(401), "resend")).toMatchObject({
      code: "AUTH_REJECTED",
      retryable: false,
    });
    expect(classifyTransportError(http(403), "resend")).toMatchObject({
      code: "AUTH_REJECTED",
      retryable: false,
    });
  });

  it("maps a 403 for an unverified From domain to FROM_DOMAIN_UNVERIFIED, not a sign-in failure", () => {
    const error = http(403, {
      message: "The salesandcollect.com domain is not verified. Please, add and verify your domain on https://resend.com/domains",
    });
    expect(classifyTransportError(error, "resend")).toMatchObject({
      code: "FROM_DOMAIN_UNVERIFIED",
      retryable: false,
    });
  });

  it("maps 422 to invalid recipient, not retryable", () => {
    expect(classifyTransportError(http(422), "resend")).toMatchObject({
      code: "EMAIL_INVALID_RECIPIENT",
      retryable: false,
    });
  });

  it("maps other 4xx to transport failed, not retryable", () => {
    expect(classifyTransportError(http(400), "resend")).toMatchObject({
      code: "EMAIL_TRANSPORT_FAILED",
      retryable: false,
    });
  });

  it("returns a fallback message for empty or non-error values", () => {
    expect(classifyTransportError(undefined, "resend").message).toBe("Email provider request failed");
    expect(classifyTransportError("boom", "resend").message).toBe("boom");
  });
});

describe("classifyTransportError (redaction)", () => {
  it("strips Resend keys, bearer tokens and explicit secrets from messages", () => {
    const error = new EmailTransportHttpError({
      httpStatus: 401,
      message: "Bad key re_AbCdEf123456789 used with Bearer abc.def-123 and hunter2-secret",
    });
    const result = classifyTransportError(error, "resend", { secrets: ["hunter2-secret"] });
    expect(result.message).not.toContain("re_AbCdEf123456789");
    expect(result.message).not.toContain("abc.def-123");
    expect(result.message).not.toContain("hunter2-secret");
    expect(result.message).toContain("[REDACTED]");
  });

  it("redactSecrets ignores blank secrets", () => {
    expect(redactSecrets("plain text", ["  "])).toBe("plain text");
  });
});

describe("classifyTransportError (smtp)", () => {
  it("maps EAUTH and 535 to SMTP_AUTH_FAILED", () => {
    expect(classifyTransportError({ code: "EAUTH" }, "smtp").code).toBe("SMTP_AUTH_FAILED");
    expect(classifyTransportError({ responseCode: 535 }, "smtp")).toMatchObject({
      code: "SMTP_AUTH_FAILED",
      retryable: false,
    });
  });

  it("maps recipient rejections to invalid recipient", () => {
    expect(classifyTransportError({ responseCode: 550 }, "smtp").code).toBe("EMAIL_INVALID_RECIPIENT");
    expect(classifyTransportError({ code: "EENVELOPE" }, "smtp").code).toBe("EMAIL_INVALID_RECIPIENT");
  });

  it("treats 4xx SMTP replies as transient", () => {
    expect(classifyTransportError({ responseCode: 451 }, "smtp")).toMatchObject({
      code: "EMAIL_TRANSPORT_FAILED",
      retryable: true,
    });
  });

  it("treats connection errors as transient", () => {
    expect(classifyTransportError({ code: "ECONNECTION" }, "smtp")).toMatchObject({
      code: "EMAIL_TRANSPORT_FAILED",
      retryable: true,
    });
  });
});

describe("classifyTransportError (gmail api)", () => {
  it("maps 401 to AUTH_EXPIRED so the user is asked to reconnect", () => {
    expect(classifyTransportError(http(401, { message: "Invalid Credentials" }), "gmail")).toMatchObject({
      code: "AUTH_EXPIRED",
      retryable: false,
    });
  });

  it("maps a 403 for missing scope to SCOPE_MISSING", () => {
    const error = http(403, {
      message: "Request had insufficient authentication scopes.",
      providerType: "insufficientPermissions",
    });
    expect(classifyTransportError(error, "gmail")).toMatchObject({ code: "SCOPE_MISSING", retryable: false });
  });

  it("maps Gmail per-user rate limits to retryable and the daily limit to not retryable", () => {
    expect(
      classifyTransportError(http(403, { message: "x", providerType: "userRateLimitExceeded" }), "gmail"),
    ).toMatchObject({ code: "EMAIL_PROVIDER_RATE_LIMITED", retryable: true });
    expect(
      classifyTransportError(http(403, { message: "x", providerType: "dailyLimitExceeded" }), "gmail"),
    ).toMatchObject({ code: "EMAIL_PROVIDER_RATE_LIMITED", retryable: false });
  });

  it("maps a 400 for an invalid recipient header to invalid recipient", () => {
    expect(classifyTransportError(http(400, { message: "Invalid To header" }), "gmail")).toMatchObject({
      code: "EMAIL_INVALID_RECIPIENT",
      retryable: false,
    });
  });

  it("maps network failures on the gmail path to transport failed, retryable", () => {
    expect(classifyTransportError(new TypeError("fetch failed"), "gmail")).toMatchObject({
      code: "EMAIL_TRANSPORT_FAILED",
      retryable: true,
    });
  });
});

describe("isAmbiguousTransportError", () => {
  it("flags timeouts as ambiguous", () => {
    expect(isAmbiguousTransportError(http(408))).toBe(true);
    expect(isAmbiguousTransportError(Object.assign(new Error("aborted"), { name: "AbortError" }))).toBe(true);
    expect(isAmbiguousTransportError({ code: "ETIMEDOUT" })).toBe(true);
  });

  it("does not flag definite failures", () => {
    expect(isAmbiguousTransportError(http(500))).toBe(false);
    expect(isAmbiguousTransportError(http(429))).toBe(false);
    expect(isAmbiguousTransportError(new Error("refused"))).toBe(false);
  });
});

describe("failure code helpers", () => {
  it("narrows known codes and rejects unknown ones", () => {
    expect(asFailureCode("EMAIL_SUPPRESSED")).toBe("EMAIL_SUPPRESSED");
    expect(asFailureCode("SOMETHING_ELSE")).toBeNull();
  });

  it("marks only rate limit and transport failures as retryable", () => {
    expect(isRetryableFailureCode("EMAIL_PROVIDER_RATE_LIMITED")).toBe(true);
    expect(isRetryableFailureCode("EMAIL_TRANSPORT_FAILED")).toBe(true);
    expect(isRetryableFailureCode("EMAIL_SEND_OUTCOME_UNKNOWN")).toBe(false);
    expect(isRetryableFailureCode("EMAIL_SUPPRESSED")).toBe(false);
  });
});
