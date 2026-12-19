import { handleCompanyAi } from "@/lib/whatsapp/ai/company-ai-handler";
import { meterRoute } from "@/lib/cpu-meter";

export const runtime = "nodejs";
export const maxDuration = 180;

export const GET = meterRoute("api:company-ai/[...path] GET", handleCompanyAi);
export const POST = meterRoute("api:company-ai/[...path] POST", handleCompanyAi);
