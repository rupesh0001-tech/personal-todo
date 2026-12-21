import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import type { TaskItem, TaskBucket, TaskPriority } from "@/lib/types";

export const dynamic = "force-dynamic";

function serializeTask(task: {
  id: string;
  title: string;
  description: string;
  bucket: string;
  dueDate: string | null;
  priority: number;
  completed: boolean;
  completedAt: Date | null;
  position: number;
  label: string;
  createdAt: Date;
  updatedAt: Date;
}): TaskItem {
  return {
    id: task.id,
    title: task.title,
    description: task.description,
    bucket: (task.bucket === "WEEKLY" ? "WEEKLY" : "DATE") as TaskBucket,
    dueDate: task.dueDate,
    priority: ([1, 2, 3, 4].includes(task.priority) ? task.priority : 4) as TaskPriority,
    completed: task.completed,
    completedAt: task.completedAt ? task.completedAt.toISOString() : null,
    position: task.position,
    label: task.label,
    createdAt: task.createdAt.toISOString(),
    updatedAt: task.updatedAt.toISOString(),
  };
}

export async function GET() {
  try {
    const tasks = await prisma.task.findMany({
      orderBy: [{ position: "asc" }, { createdAt: "asc" }],
    });
    return NextResponse.json({
      tasks: tasks.map(serializeTask),
      fetchedAt: new Date().toISOString(),
    });
  } catch (error) {
    console.error("GET /api/tasks failed:", error);
    return NextResponse.json({ error: "Failed to load tasks" }, { status: 500 });
  }
}
