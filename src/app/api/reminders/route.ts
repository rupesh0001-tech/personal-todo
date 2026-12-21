import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import type { ReminderItem, ReminderStatus } from "@/lib/reminders";

export const dynamic = "force-dynamic";

function parseMinutesJson(raw: string): number[] {
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((n): n is number => typeof n === "number" && Number.isFinite(n));
  } catch {
    return [];
  }
}

function serializeReminder(r: {
  id: string;
  title: string;
  description: string | null;
  deadline: Date | null;
  customNotifyMinutes: string;
  useDefaultTimes: boolean;
  status: string;
  completedAt: Date | null;
  trashedAt: Date | null;
  sortOrder: number;
  notifyStartDate: string | null;
  createdAt: Date;
  updatedAt: Date;
}): ReminderItem {
  const status: ReminderStatus =
    r.status === "completed" || r.status === "trashed" ? r.status : "active";
  return {
    id: r.id,
    title: r.title,
    description: r.description,
    deadline: r.deadline ? r.deadline.toISOString() : null,
    customNotifyMinutes: parseMinutesJson(r.customNotifyMinutes),
    useDefaultTimes: r.useDefaultTimes,
    status,
    completedAt: r.completedAt ? r.completedAt.toISOString() : null,
    trashedAt: r.trashedAt ? r.trashedAt.toISOString() : null,
    sortOrder: r.sortOrder,
    notifyStartDate: r.notifyStartDate,
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
  };
}

export async function GET() {
  try {
    const reminders = await prisma.reminder.findMany({
      orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
    });
    return NextResponse.json({
      reminders: reminders.map(serializeReminder),
      fetchedAt: new Date().toISOString(),
    });
  } catch (error) {
    console.error("GET /api/reminders failed:", error);
    return NextResponse.json({ error: "Failed to load reminders" }, { status: 500 });
  }
}
