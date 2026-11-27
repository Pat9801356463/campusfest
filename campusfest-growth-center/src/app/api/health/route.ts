import { getStore } from "@/lib/store";
import { llmConfigured } from "@/ai/agent";
import { handle } from "@/lib/http";

export const dynamic = "force-dynamic";
export const GET = handle(async () => {
  const s = await getStore();
  return { ok: true, db: s.dialect, llm: llmConfigured() ? process.env.LLM_PROVIDER || "google" : "offline-analyst", brands: (await s.all("brands")).length };
});
