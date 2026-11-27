import { getStore } from "@/lib/store";
import { addPayment } from "@/lib/mutations";
import { handle, body } from "@/lib/http";
import type { Payment } from "@/lib/types";

export const dynamic = "force-dynamic";
export const GET = handle(async () => (await getStore()).all<Payment>("payments"));
export const POST = handle(async (req: Request) => addPayment(await body<Partial<Payment>>(req)));
