import { deletePayment } from "@/lib/mutations";
import { handle } from "@/lib/http";

type P = { params: Promise<{ id: string }> };
export const DELETE = handle(async (_req: Request, { params }: P) => deletePayment((await params).id));
