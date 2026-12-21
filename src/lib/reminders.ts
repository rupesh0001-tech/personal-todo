export type ReminderStatus = "active" | "completed" | "trashed";

export type ReminderSound = "Chime" | "Ping" | "Bell" | "Silent";

export interface ReminderItem {
  id: string;
  title: string;
  description: string | null;
  deadline: string | null; // ISO string or null
  customNotifyMinutes: number[]; // minutes from midnight (e.g. 540 = 9:00 AM)
  useDefaultTimes: boolean;
  status: ReminderStatus;
  completedAt: string | null;
  trashedAt: string | null;
  sortOrder: number;
  notifyStartDate: string | null; // YYYY-MM-DD or null
  createdAt: string;
  updatedAt: string;
}

export interface ReminderSettings {
  defaultNotifyMinutes: number[]; // default [540, 1080] (9:00 AM, 6:00 PM)
  reminderSound: ReminderSound;
  morningUnlockNotify: boolean;
  defaultSnoozeMinutes: 5 | 10 | 15 | 30;
}

export const DEFAULT_REMINDER_SETTINGS: ReminderSettings = {
  defaultNotifyMinutes: [540, 1080],
  reminderSound: "Chime",
  morningUnlockNotify: true,
  defaultSnoozeMinutes: 10,
};

export const REMINDER_COLORS = {
  accent: "#2F6FEB",
  defaultNotify: "#2EC2EF",
  urgent: "#E53935",
  pastelBlue: "#B4C0FC",
  pastelYellow: "#FFF48D",
  pastelGreen: "#CFF3E7",
  pastelPink: "#FFC3F5",
} as const;

export const RETENTION_MS = 24 * 60 * 60 * 1000; // 24 hours auto-purge

export function isNearDeadline(r: ReminderItem, now: Date = new Date()): boolean {
  if (!r.deadline || r.status !== "active") return false;
  const dl = new Date(r.deadline).getTime();
  const diff = dl - now.getTime();
  return diff > 0 && diff <= RETENTION_MS;
}

export function isReminderOverdue(r: ReminderItem, now: Date = new Date()): boolean {
  if (!r.deadline || r.status !== "active") return false;
  return new Date(r.deadline).getTime() < now.getTime();
}

export function isReminderToday(r: ReminderItem, now: Date = new Date()): boolean {
  if (!r.deadline) return false;
  const dl = new Date(r.deadline);
  return (
    dl.getFullYear() === now.getFullYear() &&
    dl.getMonth() === now.getMonth() &&
    dl.getDate() === now.getDate()
  );
}

export function isReminderTomorrow(r: ReminderItem, now: Date = new Date()): boolean {
  if (!r.deadline) return false;
  const tomorrow = new Date(now);
  tomorrow.setDate(tomorrow.getDate() + 1);
  const dl = new Date(r.deadline);
  return (
    dl.getFullYear() === tomorrow.getFullYear() &&
    dl.getMonth() === tomorrow.getMonth() &&
    dl.getDate() === tomorrow.getDate()
  );
}

export function isReminderScheduled(r: ReminderItem, now: Date = new Date()): boolean {
  if (!r.deadline || r.status !== "active") return false;
  const endOfToday = new Date(now);
  endOfToday.setHours(23, 59, 59, 999);
  return new Date(r.deadline).getTime() > endOfToday.getTime();
}

export function formatMinutes(totalMinutes: number): string {
  const clamped = ((totalMinutes % 1440) + 1440) % 1440;
  const h24 = Math.floor(clamped / 60);
  const m = clamped % 60;
  const period = h24 >= 12 ? "PM" : "AM";
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${h12}:${String(m).padStart(2, "0")} ${period}`;
}

export function minutesToTimeInput(totalMinutes: number): string {
  const clamped = ((totalMinutes % 1440) + 1440) % 1440;
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

export function timeInputToMinutes(value: string): number | null {
  const [hStr, mStr] = value.split(":");
  const h = Number(hStr);
  const m = Number(mStr);
  if (!Number.isInteger(h) || !Number.isInteger(m) || h < 0 || h > 23 || m < 0 || m > 59) {
    return null;
  }
  return h * 60 + m;
}

export function getEffectiveNotifyTimes(
  reminder: ReminderItem,
  defaultNotifyMinutes: number[]
): number[] {
  const set = new Set<number>();
  if (reminder.useDefaultTimes) {
    for (const m of defaultNotifyMinutes) set.add(m);
  }
  for (const m of reminder.customNotifyMinutes) set.add(m);
  if (set.size === 0) {
    const fallback = defaultNotifyMinutes.length > 0 ? defaultNotifyMinutes : [540, 1080];
    for (const m of fallback) set.add(m);
  }
  return Array.from(set).sort((a, b) => a - b);
}

export function getRetentionCountdown(
  isoTimestamp: string | null,
  prefix: "Clears in" | "Deletes in",
  now: Date = new Date()
): string | null {
  if (!isoTimestamp) return null;
  const elapsed = now.getTime() - new Date(isoTimestamp).getTime();
  const remaining = Math.max(0, RETENTION_MS - elapsed);
  const hours = Math.floor(remaining / (3600 * 1000));
  const mins = Math.floor((remaining % (3600 * 1000)) / (60 * 1000));
  return `${prefix} ${hours}h ${mins}m`;
}

export function formatDeadlineLabel(iso: string | null, now: Date = new Date()): string {
  if (!iso) return "No deadline";
  const dl = new Date(iso);
  const timeStr = dl.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  if (
    dl.getFullYear() === now.getFullYear() &&
    dl.getMonth() === now.getMonth() &&
    dl.getDate() === now.getDate()
  ) {
    return `Today, ${timeStr}`;
  }
  const tomorrow = new Date(now);
  tomorrow.setDate(tomorrow.getDate() + 1);
  if (
    dl.getFullYear() === tomorrow.getFullYear() &&
    dl.getMonth() === tomorrow.getMonth() &&
    dl.getDate() === tomorrow.getDate()
  ) {
    return `Tomorrow, ${timeStr}`;
  }
  return dl.toLocaleDateString([], { day: "numeric", month: "short" }) + `, ${timeStr}`;
}
