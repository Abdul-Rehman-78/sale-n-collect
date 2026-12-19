import { PWA_WORKER_SCRIPT } from "@/lib/pwa/worker-script";

export const dynamic = "force-static";

export function GET() {
  return new Response(PWA_WORKER_SCRIPT, {
    headers: {
      "Content-Type": "application/javascript; charset=utf-8",
      "Cache-Control": "public, max-age=0, must-revalidate",
    },
  });
}
