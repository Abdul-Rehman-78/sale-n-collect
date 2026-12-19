import type { LineInput } from "@/actions/documents";

/** Client document line; `descriptionUr` persists once Agent 1 whitelists save. */
export type DocumentLineState = LineInput & { descriptionUr?: string };
