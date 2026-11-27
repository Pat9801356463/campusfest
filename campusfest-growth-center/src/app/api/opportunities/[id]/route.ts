import { updateOpportunity } from "@/lib/mutations";
import { handle, body } from "@/lib/http";
import { parseAsOf } from "@/lib/asof";
import type { Stage } from "@/lib/types";

type P = { params: Promise<{ id: string }> };
export const PATCH = handle(async (req: Request, { params }: P) => {
  const b = await body<{ asOf?: string; stage?: Stage; proposed_value_inr?: number | string; confirmed_value_inr?: number | string; owner_name?: string }>(req);
  const num = (v: unknown) => (v === undefined || v === "" || v === null ? undefined : Number(v));
  return updateOpportunity((await params).id, {
    stage: b.stage || undefined, proposed_value_inr: num(b.proposed_value_inr), confirmed_value_inr: num(b.confirmed_value_inr), owner_name: b.owner_name || undefined,
  }, parseAsOf(b.asOf).asOf, "user");
});
