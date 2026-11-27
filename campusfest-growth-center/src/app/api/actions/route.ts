import { getDataset } from "@/lib/data";
import { snapshot } from "@/lib/metrics";
import { campaignActions, leakTasks, staleTasks } from "@/lib/decide";
import { createTasks, ValidationError } from "@/lib/mutations";
import { handle, body } from "@/lib/http";
import { parseAsOf } from "@/lib/asof";

/** Decision-panel buttons: turn a verdict / leak list / stale list into tasks (user-initiated). */
export const POST = handle(async (req: Request) => {
  const b = await body<{ kind: "campaign" | "leaks" | "warm_leaks" | "stale"; campaignId?: string; asOf?: string }>(req);
  const s = snapshot(await getDataset("working"), parseAsOf(b.asOf).asOf);
  const drafts = b.kind === "campaign" ? campaignActions(s, String(b.campaignId)) : b.kind === "stale" ? staleTasks(s) : leakTasks(s, { warmOnly: b.kind === "warm_leaks" });
  if (!drafts.length) throw new ValidationError("Nothing to create for that action on this date");
  return createTasks(drafts, "user");
});
