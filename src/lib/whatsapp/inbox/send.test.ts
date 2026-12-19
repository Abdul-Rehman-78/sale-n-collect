import { beforeEach, describe, it, expect, vi } from "vitest";
import type { Context } from "./server";
const state = vi.hoisted(() => ({
  message: null as Record<string, unknown> | null,
  lastInboundAt: new Date().toISOString(),
  // When set, writes to WhatsAppConversation fail like a PostgREST 400 would.
  conversationUpdateError: null as string | null,
  attachment: {
    id: "attachment-a",
    state: "ready",
    mediaId: "meta-media",
    mime: "image/png",
  },
}));
vi.mock("@/lib/supabase/server", () => ({
  getSupabaseServiceRole: () => ({
    rpc: async () => ({ data: true, error: null }),
    from: (table: string) => {
      let operation = "read";
      let patch: Record<string, unknown> = {};
      const builder = {
        select: () => builder,
        eq: () => builder,
        order: () => builder,
        limit: () => builder,
        insert: (p: Record<string, unknown>) => {
          operation = "insert";
          patch = p;
          return builder;
        },
        update: (p: Record<string, unknown>) => {
          operation = "update";
          patch = p;
          return builder;
        },
        maybeSingle: async () => ({
          data:
            table === "WhatsAppConversation"
              ? {
                  id: "c1",
                  recipient: "923001234567",
                  lastInboundAt: state.lastInboundAt,
                }
              : table === "WhatsAppInboxMessage"
                ? state.message
                : null,
          error: null,
        }),
        single: async () => {
          if (table === "WhatsAppInboxAttachment")
            return { data: state.attachment, error: null };
          if (operation === "insert") state.message = { id: "m1", ...patch };
          return { data: state.message, error: null };
        },
        then: (resolve: (r: unknown) => unknown) => {
          if (operation === "update" && table === "WhatsAppInboxMessage")
            Object.assign(state.message!, patch);
          if (operation === "update" && table === "WhatsAppConversation" && state.conversationUpdateError)
            return Promise.resolve(resolve({ data: null, error: { message: state.conversationUpdateError } }));
          return Promise.resolve(resolve({ data: null, error: null }));
        },
      };
      return builder;
    },
  }),
}));
import { send } from "./server";
const ctx = {
  tenant: "tenant-a",
  user: { id: "user-a" },
  row: { phoneNumberId: "phone-a" },
  account: {
    status: "ready",
    source: "own",
    phoneNumberId: "phone-a",
    accessToken: "company-token",
  },
} as unknown as Context;
beforeEach(() => {
  state.message = null;
  state.lastInboundAt = new Date().toISOString();
  state.conversationUpdateError = null;
  vi.restoreAllMocks();
});
describe("outbound inbox", () => {
  it("sends using the company account and reuses an already-reserved client request", async () => {
    const fetch = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(
        new Response(JSON.stringify({ messages: [{ id: "wamid-a" }] })),
      );
    const input = {
      conversationId: "c1",
      requestId: "11111111-1111-4111-8111-111111111111",
      payload: { type: "text", text: "Hello" },
    };
    expect((await send(ctx, input)).status).toBe("sent");
    await send(ctx, input);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch.mock.calls[0][0]).toContain("phone-a/messages");
    expect(fetch.mock.calls[0][1]?.headers).toMatchObject({
      Authorization: "Bearer company-token",
    });
  });
  it("blocks free-form sends after window expiry without contacting Meta", async () => {
    state.lastInboundAt = "2020-01-01T00:00:00Z";
    const fetch = vi.spyOn(globalThis, "fetch");
    await expect(
      send(ctx, {
        conversationId: "c1",
        requestId: "11111111-1111-4111-8111-111111111111",
        payload: { type: "text", text: "Late" },
      }),
    ).rejects.toThrow("window is closed");
    expect(fetch).not.toHaveBeenCalled();
  });
  it("does not automatically resend uncertain network outcomes", async () => {
    const fetch = vi
      .spyOn(globalThis, "fetch")
      .mockRejectedValue(new DOMException("Timed out", "TimeoutError"));
    const input = {
      conversationId: "c1",
      requestId: "11111111-1111-4111-8111-111111111111",
      payload: { type: "text", text: "Hello" },
    };
    expect((await send(ctx, input)).status).toBe("unconfirmed");
    await send(ctx, input);
    expect(fetch).toHaveBeenCalledTimes(1);
  });
  it("keeps a Meta-accepted send as sent when local bookkeeping fails afterwards", async () => {
    // Regression: the conversation update after a successful Meta call threw (column missing in
    // dev at the time), and the catch relabelled the accepted message "unconfirmed".
    state.conversationUpdateError = 'column "needsHumanSince" of relation "WhatsAppConversation" does not exist';
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ messages: [{ id: "wamid-accepted" }] })),
    );
    const sent = await send(ctx, {
      conversationId: "c1",
      requestId: "11111111-1111-4111-8111-111111111111",
      payload: { type: "text", text: "Hello" },
    });
    expect(sent.status).toBe("sent");
    expect(sent.providerMessageId).toBe("wamid-accepted");
    expect(sent.error ?? "").toBe("");
  });
  it("sends validated owned media IDs", async () => {
    const fetch = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(
        new Response(JSON.stringify({ messages: [{ id: "wamid-media" }] })),
      );
    await send(ctx, {
      conversationId: "c1",
      requestId: "11111111-1111-4111-8111-111111111111",
      payload: {
        type: "image",
        attachmentId: "attachment-a",
        caption: "Receipt",
      },
    });
    expect(JSON.parse(fetch.mock.calls[0][1]!.body as string)).toMatchObject({
      type: "image",
      image: { id: "meta-media", caption: "Receipt" },
    });
  });
  it("keeps explicit provider rejections visible as failures", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ error: { code: 131026 } }), {
        status: 400,
      }),
    );
    expect(
      (
        await send(ctx, {
          conversationId: "c1",
          requestId: "11111111-1111-4111-8111-111111111111",
          payload: { type: "text", text: "Hello" },
        })
      ).status,
    ).toBe("failed");
  });
});

describe("template replies inside the open reply window", () => {
  const requestId = "33333333-3333-4333-8333-333333333333";
  const replyPayload = () => ({
    type: "template" as const,
    template: {
      name: "erp_payment_thanks",
      language: "en",
      components: [
        {
          type: "body",
          parameters: [
            { type: "text", text: "Acme Traders" },
            { type: "text", text: "50,000" },
          ],
        },
      ],
    },
  });
  const BODY = {
    type: "BODY",
    text: "Dear {{customer_name}}, paid *PKR {{payment_amount}}*.",
  };
  // Each test uses its own WABA id so the module-level template cache cannot leak between cases.
  function setup(wabaId: string, components: unknown[]) {
    const scoped = { ...ctx, row: { ...ctx.row, wabaId } } as Context;
    const fetch = vi.spyOn(globalThis, "fetch").mockImplementation(async (input) =>
      String(input).includes("message_templates")
        ? new Response(
            JSON.stringify({
              data: [
                {
                  name: "erp_payment_thanks",
                  language: "en",
                  status: "APPROVED",
                  category: "MARKETING",
                  components,
                },
              ],
            }),
          )
        : new Response(JSON.stringify({ messages: [{ id: "wamid-tpl" }] })),
    );
    return { scoped, fetch };
  }
  function sentBody(fetch: { mock: { calls: unknown[][] } }) {
    const call = fetch.mock.calls.find(([url]) => String(url).includes("phone-a/messages"));
    return JSON.parse((call![1] as RequestInit).body as string);
  }

  it("sends the rendered text as a plain message while the window is open", async () => {
    const { scoped, fetch } = setup("waba-open", [BODY]);
    const sent = await send(scoped, {
      conversationId: "c1",
      requestId,
      payload: replyPayload(),
    });
    expect(sentBody(fetch)).toMatchObject({
      type: "text",
      text: { body: "Dear Acme Traders, paid *PKR 50,000*." },
    });
    expect(sentBody(fetch).template).toBeUndefined();
    expect(sent.status).toBe("sent");
    expect(sent.payload.type).toBe("text");
    expect(sent.payload.template).toBeUndefined();
  });

  it("keeps the template send once the window has closed", async () => {
    state.lastInboundAt = "2020-01-01T00:00:00Z";
    const { scoped, fetch } = setup("waba-closed", [BODY]);
    await send(scoped, { conversationId: "c1", requestId, payload: replyPayload() });
    expect(sentBody(fetch).type).toBe("template");
    expect(sentBody(fetch).template.name).toBe("erp_payment_thanks");
  });

  it("keeps the template send inside the safety margin before the window closes", async () => {
    state.lastInboundAt = new Date(Date.now() - (86400000 - 2 * 60 * 1000)).toISOString();
    const { scoped, fetch } = setup("waba-margin", [BODY]);
    await send(scoped, { conversationId: "c1", requestId, payload: replyPayload() });
    expect(sentBody(fetch).type).toBe("template");
  });

  it("keeps templates with buttons as template sends", async () => {
    const { scoped, fetch } = setup("waba-buttons", [
      BODY,
      { type: "BUTTONS", buttons: [{ type: "URL", text: "Pay", url: "https://example.com" }] },
    ]);
    await send(scoped, { conversationId: "c1", requestId, payload: replyPayload() });
    expect(sentBody(fetch).type).toBe("template");
  });

  it("resends as the original template when Meta rejects the converted text", async () => {
    // Local window reads open but Meta's has closed: Meta refuses the text (definite rejection, nothing delivered).
    const scoped = { ...ctx, row: { ...ctx.row, wabaId: "waba-fallback" } } as Context;
    let messageCalls = 0;
    const fetch = vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      if (String(input).includes("message_templates"))
        return new Response(
          JSON.stringify({
            data: [{ name: "erp_payment_thanks", language: "en", status: "APPROVED", category: "MARKETING", components: [BODY] }],
          }),
        );
      messageCalls += 1;
      return messageCalls === 1
        ? new Response(JSON.stringify({ error: { code: 131047, message: "Re-engagement message" } }), { status: 400 })
        : new Response(JSON.stringify({ messages: [{ id: "wamid-fallback" }] }));
    });
    const sent = await send(scoped, { conversationId: "c1", requestId, payload: replyPayload() });
    const bodies = fetch.mock.calls
      .filter(([url]) => String(url).includes("phone-a/messages"))
      .map(([, init]) => JSON.parse((init as RequestInit).body as string));
    expect(bodies.map((body) => body.type)).toEqual(["text", "template"]);
    expect(sent.status).toBe("sent");
    expect(sent.providerMessageId).toBe("wamid-fallback");
    expect(sent.payload.type).toBe("template");
    expect(sent.payload.template?.name).toBe("erp_payment_thanks");
  });

  it("does not fall back for failures that may have been accepted", async () => {
    const scoped = { ...ctx, row: { ...ctx.row, wabaId: "waba-unconfirmed" } } as Context;
    const fetch = vi.spyOn(globalThis, "fetch").mockImplementation(async (input) =>
      String(input).includes("message_templates")
        ? new Response(
            JSON.stringify({
              data: [{ name: "erp_payment_thanks", language: "en", status: "APPROVED", category: "MARKETING", components: [BODY] }],
            }),
          )
        : Promise.reject(new DOMException("Timed out", "TimeoutError")),
    );
    const sent = await send(scoped, { conversationId: "c1", requestId, payload: replyPayload() });
    expect(sent.status).toBe("unconfirmed");
    expect(fetch.mock.calls.filter(([url]) => String(url).includes("phone-a/messages"))).toHaveLength(1);
  });
});
