import { z } from "zod";
import { chat } from "@/ai/agent";
import { handle, body } from "@/lib/http";
import { parseAsOf } from "@/lib/asof";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const Schema = z.object({
  messages: z.array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().max(8000) })).min(1).max(40),
  asOf: z.string().optional(),
  source: z.enum(["working", "baseline"]).optional(),
  offline: z.boolean().optional(),
});

export const POST = handle(async (req: Request) => {
  const b = Schema.parse(await body(req));
  return chat({ messages: b.messages, asOf: parseAsOf(b.asOf).asOf, source: b.source ?? "working", forceOffline: b.offline });
});
