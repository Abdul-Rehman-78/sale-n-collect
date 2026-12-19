import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { SESSION_COOKIE } from "@/lib/session-constants";
import { verifySessionCookieEdge } from "@/lib/session-cookie-edge";

const PUBLIC_PREFIXES = [
  "/login",
  "/signup",
  "/forgot-password",
  "/reset-password",
  "/register",
  "/accept-invitation",
  "/privacy",
  "/terms",
  "/welcome",
  "/robots.txt",
  "/sitemap.xml",
  "/opengraph-image",
  "/icon",
  "/icon.svg",
  "/apple-icon",
  "/apple-icon.png",
  "/branding",
  "/pwa",
  "/sw.js",
  "/offline",
  "/api/pwa/config",
  "/api/auth/clear-stale-session",
  // Verifies the signed session cookie directly and returns 401 when expired instead of HTML redirects.
  "/api/workspace/activity",
  // Same for the bell poll: it answers 0 for a signed-out session instead of a login redirect.
  "/api/notifications/unread-count",
  "/api/docs/save",
  "/api/docs/review",
  "/api/whatsapp/billing-webhook",
  "/api/whatsapp/webhook",
  "/api/webhooks",
  // Cron/worker callers have no session cookie; each route verifies its own bearer secret (401 otherwise).
  "/api/internal/email/tick",
  "/api/internal/recurring/tick",
  "/api/mailbox/sync",
  "/api/mailbox/worker",
  // Firecrawl fetches the stored PDF here with a signed, use-limited token (src/app/api/bank-statements).
  "/api/bank-statements",
  "/manifest.webmanifest",
  "/llm",
  // Logos used on the public landing page.
  "/email-providers",
  "/fbr-digital-invoicing.png",
];

function isPublicPath(pathname: string) {
  return PUBLIC_PREFIXES.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
}

function normalizePathname(pathname: string): string {
  const withoutQuery = pathname.split("?")[0] ?? pathname;
  if (withoutQuery.length > 1 && withoutQuery.endsWith("/")) {
    return withoutQuery.slice(0, -1);
  }
  return withoutQuery || "/";
}

function headersWithBrowserPath(request: NextRequest, browserPath: string): Headers {
  const headers = new Headers(request.headers);
  headers.set("x-pathname", browserPath);
  return headers;
}

function nextWithPathname(request: NextRequest): NextResponse {
  const headers = new Headers(request.headers);
  const pathname = normalizePathname(request.nextUrl.pathname);
  headers.set("x-pathname", pathname);
  // Overwrite any client value. This flag only changes presentation; normal
  // session, tenant and document permission checks still apply in the layout.
  // The print page draws its own full-screen chrome (AppShell renders children only on this path),
  // so every print route, embedded for Chromium or opened by the Print button, skips the sidebar reads.
  headers.set("x-erp-print-embed", /^\/docs\/[^/]+\/[^/]+\/print$/.test(pathname) ? "1" : "0");
  return NextResponse.next({ request: { headers } });
}

async function hasVerifiedSession(request: NextRequest): Promise<boolean> {
  const raw = request.cookies.get(SESSION_COOKIE)?.value;
  const payload = await verifySessionCookieEdge(raw);
  return payload !== null;
}

export async function middleware(request: NextRequest) {
  if (process.env.NODE_ENV === "production") {
    const proto = request.headers.get("x-forwarded-proto");
    if (proto && proto !== "https") {
      const httpsUrl = request.nextUrl.clone();
      httpsUrl.protocol = "https";
      return NextResponse.redirect(httpsUrl, 301);
    }
  }

  const pathname = normalizePathname(request.nextUrl.pathname);
  // `/events` is not an app route. Something outside this repo (a browser extension or an
  // embedded preview/devtools client pointed at localhost) polls it constantly. Answer it
  // cheaply here instead of running session verification and rendering the 404 page.
  if (pathname === "/events") {
    return new NextResponse(null, { status: 204, headers: { "Cache-Control": "no-store" } });
  }
  const loggedIn = await hasVerifiedSession(request);

  if (pathname === "/welcome") {
    if (request.headers.get("x-jadeedx-landing") === "1") {
      const headers = headersWithBrowserPath(request, "/");
      return NextResponse.next({ request: { headers } });
    }
    return NextResponse.redirect(new URL("/", request.url), 302);
  }

  if (pathname === "/" && !loggedIn) {
    const headers = headersWithBrowserPath(request, "/");
    headers.set("x-jadeedx-landing", "1");
    return NextResponse.rewrite(new URL("/welcome", request.url), { request: { headers } });
  }

  if (pathname === "/marketing" || pathname.startsWith("/marketing/")) {
    const headers = headersWithBrowserPath(request, pathname);
    return NextResponse.next({ request: { headers } });
  }

  if (isPublicPath(pathname)) {
    return NextResponse.next();
  }

  if (pathname.startsWith("/superadmin")) {
    if (!loggedIn) return NextResponse.redirect(new URL("/login", request.url));
    // Role is enforced in superadmin layout via DB session — cookie carries no role claim.
    return NextResponse.next();
  }

  if (!loggedIn && !pathname.startsWith("/_next")) {
    const login = new URL("/login", request.url);
    login.searchParams.set("next", pathname);
    return NextResponse.redirect(login);
  }

  return nextWithPathname(request);
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
