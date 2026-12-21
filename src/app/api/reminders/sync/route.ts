import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import type { ReminderItem } from "@/lib/reminders";

export const dynamic = "force-dynamic";

function isValidReminder(item: unknown): item is ReminderItem {
  if (!item || typeof item !== "object") return false;
  const c = item as Record<string, unknown>;
  return (
    typeof c.id === "string" &&
    c.id.length > 0 &&
    typeof c.title === "string" &&
    c.title.trim().length > 0
  );
}

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      upserts?: unknown[];
      deletedIds?: unknown[];
    };
    const upserts = Array.isArray(body.upserts) ? body.upserts.filter(isValidReminder) : [];
    const deletedIds = Array.isArray(body.deletedIds)
      ? body.deletedIds.filter((id): id is string => typeof id === "string" && id.length > 0)
      : [];

    if (upserts.length === 0 && deletedIds.length === 0) {
      return NextResponse.json({ ok: true, syncedAt: new Date().toISOString() });
    }

    await prisma.$transaction(async (tx) => {
      if (deletedIds.length > 0) {
        await tx.reminder.deleteMany({
          where: { id: { in: deletedIds } },
        });
      }

      for (const r of upserts) {
        const status =
          r.status === "completed" || r.status === "trashed" ? r.status : "active";
        const deadline = r.deadline ? new Date(r.deadline) : null;
        const completedAt =
          status === "completed" && r.completedAt ? new Date(r.completedAt) : null;
        const trashedAt =
          status === "trashed" && r.trashedAt ? new Date(r.trashedAt) : null;
        const customMinutes = Array.isArray(r.customNotifyMinutes)
          ? JSON.stringify(r.customNotifyMinutes.filter((n) => Number.isFinite(n)))
          : "[]";

        await tx.reminder.upsert({
          where: { id: r.id },
          update: {
            title: r.title.trim(),
            description: r.description ?? null,
            deadline,
            customNotifyMinutes: customMinutes,
            useDefaultTimes: Boolean(r.useDefaultTimes),
            status,
            completedAt,
            trashedAt,
            sortOrder: Number.isFinite(r.sortOrder) ? r.sortOrder : 0,
            notifyStartDate: r.notifyStartDate ?? null,
          },
          create: {
            id: r.id,
            title: r.title.trim(),
            description: r.description ?? null,
            deadline,
            customNotifyMinutes: customMinutes,
            useDefaultTimes: Boolean(r.useDefaultTimes),
            status,
            completedAt,
            trashedAt,
            sortOrder: Number.isFinite(r.sortOrder) ? r.sortOrder : 0,
            notifyStartDate: r.notifyStartDate ?? null,
          },
        });
      }
    });

    return NextResponse.json({
      ok: true,
      syncedAt: new Date().toISOString(),
    });
  } catch (error) {
    console.error("POST /api/reminders/sync failed:", error);
    return NextResponse.json({ error: "Reminder sync failed" }, { status: 500 });
  }
}
