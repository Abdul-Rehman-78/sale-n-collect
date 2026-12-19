import { describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
vi.mock("@/lib/session-cookie-edge", () => ({ verifySessionCookieEdge: vi.fn(async () => ({ id: "user" })) }));
import { middleware } from "./middleware";

async function embedFlag(path: string) {
  const request = new NextRequest(`http://localhost:3000${path}`, { headers: { "x-erp-print-embed": "1" } });
  return (await middleware(request)).headers.get("x-middleware-request-x-erp-print-embed");
}

describe("embedded print request", () => {
  it("sets the fast-path flag on every document print URL, embedded or opened directly", async () => {
    expect(await embedFlag("/docs/sale_invoice/SI-1/print?embed=1")).toBe("1");
    expect(await embedFlag("/docs/sale_invoice/SI-1/print")).toBe("1");
    expect(await embedFlag("/docs/sale_invoice/SI-1?embed=1")).toBe("0");
  });
});
