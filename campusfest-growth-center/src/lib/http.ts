import { NextResponse } from "next/server";
import { ValidationError } from "./mutations";

export function handle<A extends unknown[]>(fn: (...a: A) => Promise<unknown>) {
  return async (...a: A) => {
    try {
      const out = await fn(...a);
      return NextResponse.json(out ?? { ok: true });
    } catch (e) {
      const status = e instanceof ValidationError || (e as Error).name === "ZodError" ? 400 : 500;
      if (status === 500) console.error(e);
      return NextResponse.json({ error: (e as Error).message }, { status });
    }
  };
}
export async function body<T = Record<string, unknown>>(req: Request): Promise<T> {
  try { return (await req.json()) as T; } catch { throw new ValidationError("Body must be JSON"); }
}
