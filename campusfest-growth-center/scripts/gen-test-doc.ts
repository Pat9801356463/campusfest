/**
 * Regenerates docs/test-questions.md by running the 15-question test set through the copilot
 * in offline-analyst mode on a scratch SQLite copy. `npm run test-doc`
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
process.env.SQLITE_PATH = path.join(os.tmpdir(), `cf-doc-${Date.now()}.db`);
delete process.env.DATABASE_URL;

const Q: [string, string, string][] = [
  ["How many partnerships are confirmed as of 1 Apr?", "2025-03-15", "23, ₹20.9L, from the tool"],
  ["What is the qualified-to-partnership gap on 11 Apr?", "2025-03-15", "60 qualified vs 55 goal; 24 vs 28 partnerships"],
  ["Which campaigns produced deals?", "2025-04-11", "Introductions, creator referrals, partner form; none from email, LinkedIn, revival"],
  ["Why are we behind on partnerships on 15 Mar?", "2025-03-15", "Needs 11 more deals in 28 days; warm leak and stale cold pipeline"],
  ["How much cash will we have by the event?", "2025-03-15", "Modelled figure with assumptions stated; says no receipts logged"],
  ["What if collection reliability drops to 50%?", "2025-03-15", "Recomputes cash model"],
  ["Which opportunities have been stale longest?", "2025-04-11", "Ranked list with days since update"],
  ["Create tasks for the warm leak leads", "2025-04-11", "Proposes 12 tasks; waits for confirmation"],
  ["__EDIT__What is confirmed value now?", "2025-04-11", "Reflects the edit (O035 moved to partner_confirmed before asking)"],
  ["Which owner converts best?", "2025-04-11", "Opportunity-owner win rates"],
  ["How much cash have we actually received?", "2025-04-11", "Abstain: no payments logged"],
  ["Did the Mosaic Mobility activation bring more visitors?", "2025-04-11", "Abstain: association only, no causal evidence"],
  ["Why did brands decline?", "2025-04-11", "Abstain: no reason field"],
  ["What was our cost per deal on LinkedIn?", "2025-04-11", "Abstain: no spend data"],
  ["Will we hit the 28 partnerships target?", "2025-03-15", "Gives a pace-based range with stated assumptions, not a promise"],
];

(async () => {
  const { chat } = await import("../src/ai/agent");
  const { resetDemo, updateOpportunity } = await import("../src/lib/mutations");
  await resetDemo();
  let md = "# Copilot test set\n\nEach question run through the copilot in **offline-analyst mode** (deterministic; same tools and grounding validator the LLM path uses) on the working copy reset to baseline. Regenerate: `npm run test-doc`. Automated assertions: `tests/chatbot.test.ts`.\n\n";
  let i = 0;
  for (const [raw, asOf, exp] of Q) {
    i++;
    let q = raw;
    if (q.startsWith("__EDIT__")) { q = q.slice(8); await updateOpportunity("O035", { stage: "partner_confirmed" }, "2025-04-11"); }
    const r = await chat({ messages: [{ role: "user", content: q }], asOf, source: "working", forceOffline: true });
    md += `## ${i}. ${q}\n\n*Dashboard date:* ${asOf} · *Expected:* ${exp}\n\n*Tools:* ${[...new Set(r.tools.map((t) => t.name))].join(", ")} · *Grounding:* ${r.grounding.ok ? "pass" : "FAIL"} (${r.grounding.checked} numbers) · *Abstained:* ${r.abstain_topic ?? "no"}${r.proposals.length ? ` · *Proposal pending:* ${r.proposals[0].summary}` : ""}\n\n${r.reply.split("\n").map((l) => "> " + l).join("\n")}\n\n`;
    if (raw.startsWith("__EDIT__")) await resetDemo();
  }
  fs.writeFileSync(path.resolve(__dirname, "../docs/test-questions.md"), md);
  console.log(`wrote docs/test-questions.md (${(md.match(/Grounding:\* pass/g) ?? []).length}/15 grounded)`);
  process.exit(0);
})();
