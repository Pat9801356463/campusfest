import { resetDemo } from "@/lib/mutations";
import { handle } from "@/lib/http";

export const POST = handle(async () => { await resetDemo(); return { ok: true, restored_from: "baseline" }; });
