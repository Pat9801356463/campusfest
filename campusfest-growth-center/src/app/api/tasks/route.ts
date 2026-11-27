import { getStore } from "@/lib/store";
import { createTasks } from "@/lib/mutations";
import { handle, body } from "@/lib/http";
import type { Task } from "@/lib/types";

export const dynamic = "force-dynamic";
export const GET = handle(async () => (await (await getStore()).all<Task>("tasks")).sort((a, b) => b.created_at.localeCompare(a.created_at)));
export const POST = handle(async (req: Request) => {
  const b = await body<Partial<Task> | { tasks: Partial<Task>[] }>(req);
  return createTasks("tasks" in b && Array.isArray(b.tasks) ? b.tasks : [b as Partial<Task>], "user");
});
