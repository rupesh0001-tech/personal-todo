import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import type { SyncPayload, TaskItem } from "@/lib/types";

export const dynamic = "force-dynamic";

function isValidTask(item: unknown): item is TaskItem {
  if (!item || typeof item !== "object") return false;
  const candidate = item as Record<string, unknown>;
  return (
    typeof candidate.id === "string" &&
    candidate.id.length > 0 &&
    typeof candidate.title === "string" &&
    candidate.title.trim().length > 0
  );
}

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as Partial<SyncPayload>;
    const upserts = Array.isArray(body.upserts) ? body.upserts.filter(isValidTask) : [];
    const deletedIds = Array.isArray(body.deletedIds)
      ? body.deletedIds.filter((id): id is string => typeof id === "string" && id.length > 0)
      : [];

    if (upserts.length === 0 && deletedIds.length === 0) {
      return NextResponse.json({ ok: true, syncedAt: new Date().toISOString() });
    }

    await prisma.$transaction(async (tx) => {
      if (deletedIds.length > 0) {
        await tx.task.deleteMany({
          where: { id: { in: deletedIds } },
        });
      }

      for (const task of upserts) {
        const bucket = task.bucket === "WEEKLY" ? "WEEKLY" : "DATE";
        const dueDate = bucket === "DATE" ? task.dueDate ?? null : null;
        const priority = [1, 2, 3, 4].includes(task.priority) ? task.priority : 4;
        const completedAt = task.completed && task.completedAt ? new Date(task.completedAt) : null;

        await tx.task.upsert({
          where: { id: task.id },
          update: {
            title: task.title.trim(),
            description: task.description ?? "",
            bucket,
            dueDate,
            priority,
            completed: Boolean(task.completed),
            completedAt,
            position: Number.isFinite(task.position) ? task.position : 0,
            label: task.label || "Inbox",
          },
          create: {
            id: task.id,
            title: task.title.trim(),
            description: task.description ?? "",
            bucket,
            dueDate,
            priority,
            completed: Boolean(task.completed),
            completedAt,
            position: Number.isFinite(task.position) ? task.position : 0,
            label: task.label || "Inbox",
          },
        });
      }
    });

    return NextResponse.json({
      ok: true,
      syncedAt: new Date().toISOString(),
    });
  } catch (error) {
    console.error("POST /api/tasks/sync failed:", error);
    return NextResponse.json({ error: "Sync failed" }, { status: 500 });
  }
}
