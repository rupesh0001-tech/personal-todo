import "dotenv/config";
import express from "express";
import cors from "cors";
import { PrismaClient } from "@prisma/client";

const app = express();
const prisma = new PrismaClient();
const PORT = Number(process.env.PORT || 4000);

const defaultOrigins = [
  "http://localhost:3000",
  "https://todo.rupeshhh.in",
  "https://localhost",
  "http://localhost",
  "capacitor://localhost",
  "tauri://localhost",
  "http://tauri.localhost",
  "https://tauri.localhost",
];

const allowedOrigins = Array.from(
  new Set([
    ...defaultOrigins,
    ...(process.env.CORS_ORIGINS || "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean),
  ])
);

app.use(
  cors({
    origin(origin, callback) {
      if (!origin || allowedOrigins.includes("*") || allowedOrigins.includes(origin)) {
        callback(null, true);
        return;
      }
      if (origin.endsWith(".vercel.app")) {
        callback(null, true);
        return;
      }
      callback(new Error(`Not allowed by CORS: ${origin}`));
    },
    credentials: true,
  })
);
app.use(express.json({ limit: "2mb" }));

function parseMinutesJson(raw: string): number[] {
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((n): n is number => typeof n === "number" && Number.isFinite(n));
  } catch {
    return [];
  }
}

app.get("/health", (_req, res) => {
  res.json({ ok: true, service: "personal-todo-backend", timestamp: new Date().toISOString() });
});

app.get("/api/tasks", async (_req, res) => {
  try {
    const tasks = await prisma.task.findMany({
      orderBy: [{ position: "asc" }, { createdAt: "asc" }],
    });
    res.json({
      tasks: tasks.map((t) => ({
        id: t.id,
        title: t.title,
        description: t.description,
        bucket: t.bucket === "WEEKLY" ? "WEEKLY" : "DATE",
        dueDate: t.dueDate,
        priority: [1, 2, 3, 4].includes(t.priority) ? t.priority : 4,
        completed: t.completed,
        completedAt: t.completedAt ? t.completedAt.toISOString() : null,
        position: t.position,
        label: t.label,
        createdAt: t.createdAt.toISOString(),
        updatedAt: t.updatedAt.toISOString(),
      })),
      fetchedAt: new Date().toISOString(),
    });
  } catch (err) {
    console.error("GET /api/tasks failed:", err);
    res.status(500).json({ error: "Failed to load tasks" });
  }
});

app.post("/api/tasks/sync", async (req, res) => {
  try {
    const upserts = Array.isArray(req.body?.upserts) ? req.body.upserts : [];
    const deletedIds = Array.isArray(req.body?.deletedIds)
      ? req.body.deletedIds.filter((id: unknown): id is string => typeof id === "string" && id.length > 0)
      : [];

    await prisma.$transaction(async (tx) => {
      if (deletedIds.length > 0) {
        await tx.task.deleteMany({ where: { id: { in: deletedIds } } });
      }
      for (const task of upserts) {
        if (!task || typeof task.id !== "string" || typeof task.title !== "string" || !task.title.trim()) {
          continue;
        }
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

    res.json({ ok: true, syncedAt: new Date().toISOString() });
  } catch (err) {
    console.error("POST /api/tasks/sync failed:", err);
    res.status(500).json({ error: "Sync failed" });
  }
});

app.get("/api/reminders", async (_req, res) => {
  try {
    const reminders = await prisma.reminder.findMany({
      orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
    });
    res.json({
      reminders: reminders.map((r) => ({
        id: r.id,
        title: r.title,
        description: r.description,
        deadline: r.deadline ? r.deadline.toISOString() : null,
        customNotifyMinutes: parseMinutesJson(r.customNotifyMinutes),
        useDefaultTimes: r.useDefaultTimes,
        status: r.status === "completed" || r.status === "trashed" ? r.status : "active",
        completedAt: r.completedAt ? r.completedAt.toISOString() : null,
        trashedAt: r.trashedAt ? r.trashedAt.toISOString() : null,
        sortOrder: r.sortOrder,
        notifyStartDate: r.notifyStartDate,
        createdAt: r.createdAt.toISOString(),
        updatedAt: r.updatedAt.toISOString(),
      })),
      fetchedAt: new Date().toISOString(),
    });
  } catch (err) {
    console.error("GET /api/reminders failed:", err);
    res.status(500).json({ error: "Failed to load reminders" });
  }
});

app.post("/api/reminders/sync", async (req, res) => {
  try {
    const upserts = Array.isArray(req.body?.upserts) ? req.body.upserts : [];
    const deletedIds = Array.isArray(req.body?.deletedIds)
      ? req.body.deletedIds.filter((id: unknown): id is string => typeof id === "string" && id.length > 0)
      : [];

    await prisma.$transaction(async (tx) => {
      if (deletedIds.length > 0) {
        await tx.reminder.deleteMany({ where: { id: { in: deletedIds } } });
      }
      for (const r of upserts) {
        if (!r || typeof r.id !== "string" || typeof r.title !== "string" || !r.title.trim()) {
          continue;
        }
        const status = r.status === "completed" || r.status === "trashed" ? r.status : "active";
        const deadline = r.deadline ? new Date(r.deadline) : null;
        const completedAt = status === "completed" && r.completedAt ? new Date(r.completedAt) : null;
        const trashedAt = status === "trashed" && r.trashedAt ? new Date(r.trashedAt) : null;
        const customMinutes = Array.isArray(r.customNotifyMinutes)
          ? JSON.stringify(r.customNotifyMinutes.filter((n: unknown) => typeof n === "number" && Number.isFinite(n)))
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

    res.json({ ok: true, syncedAt: new Date().toISOString() });
  } catch (err) {
    console.error("POST /api/reminders/sync failed:", err);
    res.status(500).json({ error: "Reminder sync failed" });
  }
});

app.listen(PORT, () => {
  console.log(`personal-todo-backend running on port ${PORT}`);
});
