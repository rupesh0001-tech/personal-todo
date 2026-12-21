export type TaskBucket = "WEEKLY" | "DATE";

export type TaskPriority = 1 | 2 | 3 | 4;

export interface TaskItem {
  id: string;
  title: string;
  description: string;
  bucket: TaskBucket;
  dueDate: string | null; // YYYY-MM-DD when bucket === "DATE"
  priority: TaskPriority;
  completed: boolean;
  completedAt: string | null;
  position: number;
  label: string;
  createdAt: string;
  updatedAt: string;
}

export interface SyncPayload {
  upserts: TaskItem[];
  deletedIds: string[];
}

export interface SyncResponse {
  ok: boolean;
  syncedAt: string;
}

export const PRIORITY_META: Record<
  TaskPriority,
  { label: string; short: string; color: string; border: string; bg: string }
> = {
  1: {
    label: "Priority 1",
    short: "P1",
    color: "#ff7066",
    border: "#d1453b",
    bg: "rgba(209, 69, 59, 0.16)",
  },
  2: {
    label: "Priority 2",
    short: "P2",
    color: "#ff9a14",
    border: "#eb8909",
    bg: "rgba(235, 137, 9, 0.16)",
  },
  3: {
    label: "Priority 3",
    short: "P3",
    color: "#5297ff",
    border: "#246fe0",
    bg: "rgba(36, 111, 224, 0.16)",
  },
  4: {
    label: "Priority 4",
    short: "P4",
    color: "#9a9a9a",
    border: "#5c5c5c",
    bg: "rgba(255, 255, 255, 0.06)",
  },
};

export const TASK_LABELS = ["Inbox", "Work", "Personal", "Education", "Errands"] as const;
