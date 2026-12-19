export type MetaFetchRecord = {
  url: string;
  method: string;
  body?: unknown;
  retry?: number;
};

export function createMetaFetchMock() {
  const posts: MetaFetchRecord[] = [];
  const fetchImpl = async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const method = (init?.method ?? "GET").toUpperCase();
    let body: unknown;
    if (init?.body && typeof init.body === "string") {
      try {
        body = JSON.parse(init.body);
      } catch {
        body = init.body;
      }
    }
    posts.push({ url, method, body });
    return new Response(JSON.stringify({ messages: [{ id: `wamid.mock-${posts.length}` }] }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  };
  return { posts, fetchImpl };
}
