import { setCampaignCost } from "@/lib/mutations";
import { handle, body } from "@/lib/http";

type P = { params: Promise<{ id: string }> };
export const PATCH = handle(async (req: Request, { params }: P) => {
  const b = await body<{ planned_cost_inr: number | string | null }>(req);
  const v = b.planned_cost_inr === "" || b.planned_cost_inr === null || b.planned_cost_inr === undefined ? null : Number(b.planned_cost_inr);
  return setCampaignCost((await params).id, v);
});
