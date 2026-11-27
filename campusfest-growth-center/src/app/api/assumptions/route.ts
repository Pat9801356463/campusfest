import { setAssumption } from "@/lib/mutations";
import { handle, body } from "@/lib/http";

export const PATCH = handle(async (req: Request) => {
  const b = await body<{ key: string; value: number | string }>(req);
  return setAssumption(String(b.key), Number(b.value));
});
