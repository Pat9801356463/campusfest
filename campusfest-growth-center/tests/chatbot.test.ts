/**
 * The 15-question copilot test set (docs/test-questions.md), run against the offline
 * analyst so it is deterministic in CI. The LLM path uses the same tools + validator.
 */
import { describe, it, expect, beforeAll } from "vitest";
import os from "node:os";
import path from "node:path";
import fs from "node:fs";

const tmp = path.join(os.tmpdir(), `cf-test-${Date.now()}.db`);
process.env.SQLITE_PATH = tmp;
delete process.env.DATABASE_URL;
delete process.env.LLM_API_KEY;

const { chat } = await import("@/ai/agent");
const { getStore } = await import("@/lib/store");
const { resolveProposal, updateOpportunity, resetDemo, addPayment, setCampaignCost } = await import("@/lib/mutations");
const { checkGrounding } = await import("@/ai/validator");
const { evaluate } = await import("@/ai/calc");

type M = { role: "user" | "assistant"; content: string };
async function ask(q: string, asOf = "2025-03-15", history: M[] = []) {
  const r = await chat({ messages: [...history, { role: "user", content: q }], asOf, source: "working" });
  // every answer must be numerically grounded in this turn's tool outputs
  expect(r.grounding.ok, `ungrounded: ${r.grounding.ungrounded.join(", ")}\n${r.reply}`).toBe(true);
  return r;
}

beforeAll(async () => { await getStore(); await resetDemo(); });

describe("15-question test set", () => {
  it("1. confirmed as of 1 Apr -> 23, ₹20.9L", async () => {
    const r = await ask("How many partnerships are confirmed as of 1 Apr?");
    expect(r.reply).toContain("23 confirmed partnerships");
    expect(r.reply).toContain("₹20,90,000");
    expect(r.grounding.ok).toBe(true);
  });
  it("2. qualified-to-partnership gap on 11 Apr", async () => {
    const r = await ask("What is the qualified-to-partnership gap on 11 Apr?");
    expect(r.reply).toMatch(/60 vs goal 55/);
    expect(r.reply).toMatch(/24 vs goal 28/);
  });
  it("3. which campaigns produced deals", async () => {
    const r = await ask("Which campaigns produced deals?", "2025-04-11");
    expect(r.reply).toMatch(/Creator Network Referrals.*Warm Partner Introductions.*Partner Interest Form|Creator Network Referrals/);
    expect(r.reply).toMatch(/No confirmed partnerships from: .*Brand Discovery Email/);
    expect(r.reply).toMatch(/Brand Leader LinkedIn/);
    expect(r.reply).toMatch(/Past Conversation Revival/);
  });
  it("4. why behind on 15 Mar -> 11 deals in 28 days, leak, stale cold", async () => {
    const r = await ask("Why are we behind on partnerships on 15 Mar?");
    expect(r.reply).toMatch(/11 more confirmed partnerships needed in 28 days/);
    expect(r.reply).toMatch(/qualified brands have no opportunity/);
    expect(r.reply).toMatch(/stale/i);
    expect(r.grounding.ok).toBe(true);
  });
  it("5. cash by the event is modelled and says no receipts", async () => {
    const r = await ask("How much cash will we have by the event?");
    expect(r.reply).toMatch(/Modelled/i);
    expect(r.reply).toMatch(/No payment receipts are logged/);
  });
  it("6. what if reliability drops to 50% recomputes", async () => {
    const base = await ask("How much cash will we have by the event?");
    const r = await ask("What if collection reliability drops to 50%?");
    expect(r.tools.some((t) => t.name === "cash_forecast" && (t.args as Record<string, unknown>).balance_reliability === 0.5)).toBe(true);
    expect(r.reply).not.toEqual(base.reply);
    expect(r.reply).toMatch(/vs the default assumptions/);
  });
  it("7. stale ranked list", async () => {
    const r = await ask("Which opportunities have been stale longest?", "2025-04-11");
    const days = [...r.reply.matchAll(/\*\*(\d+) days\*\*/g)].map((m) => Number(m[1]));
    expect(days.length).toBeGreaterThan(3);
    for (let i = 1; i < days.length; i++) expect(days[i]).toBeLessThanOrEqual(days[i - 1]);
  });
  it("8. create tasks for warm leak leads -> 12 proposed, waits for confirmation, then creates", async () => {
    const r = await ask("Create tasks for the warm leak leads", "2025-04-11");
    expect(r.proposals.length).toBe(1);
    expect(r.reply).toMatch(/12 task\(s\)/);
    const s = await getStore();
    expect((await s.all("tasks")).length).toBe(0); // nothing written before confirmation
    await resolveProposal(r.proposals[0].proposal_id, "confirm");
    expect((await s.all("tasks")).length).toBe(12);
    const t = await ask("Show my tasks");
    expect(t.reply).toMatch(/12 task\(s\)/);
  });
  it("9. after editing a deal value the answer reflects the edit", async () => {
    await updateOpportunity("O004", { confirmed_value_inr: 200000 }, "2025-04-11");
    const r = await ask("What is confirmed value now?", "2025-04-11");
    // O004 (Mosaic Mobility) was confirmed at its observed value; total moves accordingly
    expect(r.reply).not.toContain("₹22,40,000");
    expect(r.grounding.ok).toBe(true);
    await resetDemo();
    const back = await ask("What is confirmed value now?", "2025-04-11");
    expect(back.reply).toContain("₹22,40,000");
  });
  it("10. which owner converts best", async () => {
    const r = await ask("Which owner converts best?", "2025-04-11");
    expect(r.reply).toMatch(/Nisha Rao|Riya Kapoor|Meera Iyer/);
    expect(r.reply).toMatch(/Win rate/);
  });
  it("11. cash actually received -> abstain (no payments)", async () => {
    const r = await ask("How much cash have we actually received?");
    expect(r.reply).toMatch(/can't tell us that/);
    expect(r.abstain_topic).toBe("cash_received");
  });
  it("12. Mosaic Mobility activation visitors -> abstain causal", async () => {
    const r = await ask("Did the Mosaic Mobility activation bring more visitors?", "2025-04-11");
    expect(r.reply).toMatch(/can't tell us that/);
    expect(r.reply).toMatch(/College Partnerships/);
  });
  it("13. why did brands decline -> abstain", async () => {
    const r = await ask("Why did brands decline?", "2025-04-11");
    expect(r.reply).toMatch(/no reason field/);
  });
  it("14. cost per deal on LinkedIn -> abstain", async () => {
    const r = await ask("What was our cost per deal on LinkedIn?");
    expect(r.reply).toMatch(/No campaign spend has been entered/);
  });
  it("15. will we hit 28 -> range, not a promise", async () => {
    const r = await ask("Will we hit the 28 partnerships target?");
    expect(r.reply).toMatch(/Projection, not a promise/);
    expect(r.reply).toMatch(/\d+–\d+ confirmed partnerships/);
  });
});

describe("dynamic abstention + follow-ups", () => {
  it("cash received becomes answerable once a receipt is logged", async () => {
    await addPayment({ opportunity_id: "O004", amount_inr: 50000, kind: "advance", received_at: "2025-03-25" });
    const r = await ask("How much cash have we actually received?", "2025-04-11");
    expect(r.abstain_topic).toBeNull();
    expect(r.reply).toMatch(/₹50,000 actually received/);
    await resetDemo();
  });
  it("cost per deal becomes answerable once spend is entered", async () => {
    await setCampaignCost("SC03", 40000);
    const r = await ask("What was our cost per deal on LinkedIn?", "2025-04-11");
    expect(r.abstain_topic).toBeNull();
    await resetDemo();
  });
  it("follow-up 'which channel is worst?' after diagnosis", async () => {
    const h: M[] = [{ role: "user", content: "Why are we behind on partnerships?" }];
    const first = await ask(h[0].content);
    h.push({ role: "assistant", content: first.reply });
    const r = await ask("Which channel is worst?", "2025-03-15", h);
    expect(r.reply).toMatch(/^Worst as of/);
  });
  it("follow-up with only a new date carries the previous intent", async () => {
    const h: M[] = [{ role: "user", content: "How many partnerships are confirmed?" }];
    h.push({ role: "assistant", content: (await ask(h[0].content)).reply });
    const r = await ask("and on 11 Apr?", "2025-03-15", h);
    expect(r.reply).toContain("24 confirmed partnerships");
  });
  it("out-of-window date is refused", async () => {
    const r = await ask("How many partnerships were confirmed on 1 Jun?");
    expect(r.reply).toMatch(/outside the data window|no records/);
  });
});

describe("validator", () => {
  it("accepts lakh / grouped / percent renderings", () => {
    const src = [{ v: 2240000, r: 0.762, n: 17 }];
    expect(checkGrounding("₹22.4L, ₹22,40,000, 76%, 76.2% and 17 deals on 15 Mar 2025", src).ok).toBe(true);
  });
  it("blocks invented numbers", () => {
    const g = checkGrounding("We will close 35 deals worth ₹40L", [{ v: 17 }]);
    expect(g.ok).toBe(false);
    expect(g.ungrounded).toEqual(expect.arrayContaining(["35", "40L"]));
  });
  it("ignores IDs and dates", () => {
    expect(checkGrounding("O006 in SC03 on 2025-03-20 and 20 Mar", []).ok).toBe(true);
  });
  it("calculator", () => {
    expect(evaluate("28 - 17")).toBe(11);
    expect(evaluate("(1505000 / 17) * 2")).toBeCloseTo(177058.823529, 4);
    expect(evaluate("50% * 200000")).toBe(100000);
  });
});

process.on("exit", () => { try { fs.rmSync(tmp, { force: true }); } catch { /* ignore */ } });
