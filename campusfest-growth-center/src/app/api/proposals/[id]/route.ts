import { resolveProposal } from "@/lib/mutations";
import { handle, body } from "@/lib/http";

type P = { params: Promise<{ id: string }> };
export const POST = handle(async (req: Request, { params }: P) => {
  const b = await body<{ decision: "confirm" | "reject" }>(req);
  return resolveProposal((await params).id, b.decision === "confirm" ? "confirm" : "reject");
});
