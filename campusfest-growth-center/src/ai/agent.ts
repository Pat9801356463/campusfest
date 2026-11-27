import { generateText, tool, stepCountIs, type ModelMessage, type LanguageModel } from "ai";
import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { createAnthropic } from "@ai-sdk/anthropic";
import { TOOL_DEFS, makeCtx, runTool, type ToolCtx, type ToolName } from "./tools";
import { checkGrounding, type GroundingResult } from "./validator";
import { checkAbstain } from "./abstain";
import { systemPrompt } from "./prompt";
import { offlineAnalyst, type ChatMsg } from "./offline";
import { resolveProposal } from "@/lib/mutations";
import type { Source } from "@/lib/data";

export interface ChatResponse {
  reply: string;
  mode: "llm" | "offline" | "fallback";
  provider: string | null;
  notice?: string;
  tools: { name: string; args: unknown }[];
  proposals: ToolCtx["proposals"];
  grounding: GroundingResult & { retried: boolean };
  abstain_topic: string | null;
  as_of: string;
  source: Source;
}

function model(): { model: LanguageModel; provider: string } | null {
  const provider = (process.env.LLM_PROVIDER || "google").toLowerCase();
  const key = process.env.LLM_API_KEY || process.env.GOOGLE_GENERATIVE_AI_API_KEY || process.env.ANTHROPIC_API_KEY;
  if (!key || provider === "none") return null;
  if (provider === "anthropic") return { provider, model: createAnthropic({ apiKey: key })(process.env.LLM_MODEL || "claude-sonnet-4-5") };
  return { provider: "google", model: createGoogleGenerativeAI({ apiKey: key })(process.env.LLM_MODEL || "gemini-2.5-flash") };
}

export function llmConfigured() { return model() !== null; }

export async function chat(input: { messages: ChatMsg[]; asOf: string; source: Source; forceOffline?: boolean }): Promise<ChatResponse> {
  const ctx = await makeCtx(input.source, input.asOf, input.source === "working");
  const history = input.messages.slice(-12);
  const last = history[history.length - 1];
  if (!last || last.role !== "user" || !last.content.trim()) throw new Error("Last message must be a non-empty user message");
  const userTexts = history.filter((m) => m.role === "user").map((m) => m.content);
  const abstain = checkAbstain(last.content, ctx.ds);
  const m = input.forceOffline ? null : model();

  const offline = async (mode: "offline" | "fallback", notice?: string): Promise<ChatResponse> => {
    const r = await offlineAnalyst(ctx, history.slice(0, -1), last.content);
    const g = checkGrounding(r.reply, [r.outputs, userTexts, { as_of: ctx.asOf }]);
    return {
      reply: r.reply, mode, provider: null, notice, tools: r.tools, proposals: ctx.proposals,
      grounding: { ...g, retried: false }, abstain_topic: abstain && !abstain.answerable ? abstain.topic : null, as_of: ctx.asOf, source: ctx.source,
    };
  };

  if (!m) return offline("offline", input.forceOffline ? undefined : "No LLM key configured — answered by the built-in offline analyst (same tools, same data).");

  const calls: { name: string; args: unknown }[] = [];
  const outputs: unknown[] = [];
  const tools = Object.fromEntries(
    (Object.keys(TOOL_DEFS) as ToolName[]).map((name) => [name, tool({
      description: TOOL_DEFS[name].description,
      inputSchema: TOOL_DEFS[name].schema as never,
      execute: async (args: unknown) => {
        calls.push({ name, args });
        const out = await runTool(ctx, name, args);
        outputs.push(out);
        return out;
      },
    })]),
  );
  const system = systemPrompt({ asOf: ctx.asOf, source: ctx.source, abstain, today: new Date().toISOString().slice(0, 10) });
  const messages: ModelMessage[] = history.map((h) => ({ role: h.role, content: h.content }));

  const run = async (msgs: ModelMessage[]) => {
    const res = await generateText({
      model: m.model, system, messages: msgs, tools, stopWhen: stepCountIs(8), temperature: 0.1,
      abortSignal: AbortSignal.timeout(45_000),
    });
    return res.text?.trim() ?? "";
  };

  try {
    let reply = await run(messages);
    let g = checkGrounding(reply, [outputs, userTexts, { as_of: ctx.asOf }]);
    let retried = false;
    if (!reply || !g.ok) {
      retried = true;
      const before = ctx.proposals.length;
      const fix: ModelMessage[] = [
        ...messages,
        { role: "assistant", content: reply || "(empty)" },
        { role: "user", content: `SYSTEM CHECK: your reply contained numbers not present in any tool result this turn: ${g.ungrounded.join(", ") || "(empty reply)"}. Call the tools again and answer using only numbers they return (use calculate for arithmetic). Do not propose tasks again if you already did.` },
      ];
      reply = await run(fix);
      g = checkGrounding(reply, [outputs, userTexts, { as_of: ctx.asOf }]);
      // drop duplicate proposals created by the retry
      for (const p of ctx.proposals.splice(before)) await resolveProposal(p.proposal_id, "reject").catch(() => undefined);
    }
    if (!reply || !g.ok) {
      const fb = await offline("fallback", `The model's answer quoted numbers that are not in the data (${g.ungrounded.slice(0, 5).join(", ")}), so it was blocked. Showing the offline analyst's grounded answer instead.`);
      return { ...fb, tools: [...calls, ...fb.tools], grounding: { ...fb.grounding, retried: true } };
    }
    return {
      reply, mode: "llm", provider: m.provider, tools: calls, proposals: ctx.proposals,
      grounding: { ...g, retried }, abstain_topic: abstain && !abstain.answerable ? abstain.topic : null, as_of: ctx.asOf, source: ctx.source,
    };
  } catch (e) {
    return offline("fallback", `LLM unavailable (${(e as Error).message.slice(0, 120)}). Answered by the offline analyst.`);
  }
}
