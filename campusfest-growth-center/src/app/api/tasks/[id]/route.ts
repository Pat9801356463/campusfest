import { updateTask, deleteTask } from "@/lib/mutations";
import { handle, body } from "@/lib/http";
import type { Task } from "@/lib/types";

type P = { params: Promise<{ id: string }> };
export const PATCH = handle(async (req: Request, { params }: P) => updateTask((await params).id, await body<Partial<Task>>(req)));
export const DELETE = handle(async (_req: Request, { params }: P) => deleteTask((await params).id));
