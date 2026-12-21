"use client";

import { Capacitor } from "@capacitor/core";
import { LocalNotifications } from "@capacitor/local-notifications";
import type { TaskItem } from "@/lib/types";
import type { ReminderItem } from "@/lib/reminders";

function hashId(input: string): number {
  let hash = 0;
  for (let i = 0; i < input.length; i++) {
    hash = (hash * 31 + input.charCodeAt(i)) | 0;
  }
  return Math.abs(hash) % 1000000;
}

export async function ensureNotificationPermission(): Promise<boolean> {
  if (typeof window === "undefined") return false;

  if (Capacitor.isNativePlatform()) {
    try {
      const current = await LocalNotifications.checkPermissions();
      if (current.display === "granted") return true;
      const req = await LocalNotifications.requestPermissions();
      return req.display === "granted";
    } catch {
      return false;
    }
  }

  if ("Notification" in window) {
    if (Notification.permission === "granted") return true;
    if (Notification.permission === "denied") return false;
    const res = await Notification.requestPermission().catch(() => "denied");
    return res === "granted";
  }

  return false;
}

function nextOccurrence(minutesFromMidnight: number, baseDate?: Date): Date {
  const d = baseDate ? new Date(baseDate) : new Date();
  const h = Math.floor(minutesFromMidnight / 60);
  const m = minutesFromMidnight % 60;
  d.setHours(h, m, 0, 0);
  if (!baseDate && d.getTime() <= Date.now()) {
    d.setDate(d.getDate() + 1);
  }
  return d;
}

/**
 * Schedules native Android local notifications via Capacitor for:
 * 1) Active Reminders at default daily times (+ custom times & exact deadline)
 * 2) Active scheduled Tasks (today/tomorrow/future) at the first default time
 */
export async function syncLocalNotifications(
  tasks: TaskItem[],
  reminders: ReminderItem[],
  defaultNotifyMinutes: number[]
): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  const granted = await ensureNotificationPermission();
  if (!granted) return;

  try {
    const pending = await LocalNotifications.getPending();
    if (pending.notifications.length > 0) {
      await LocalNotifications.cancel({
        notifications: pending.notifications.map((n) => ({ id: n.id })),
      });
    }

    const notifications: Array<{
      id: number;
      title: string;
      body: string;
      schedule: { at: Date; every?: "day" };
      smallIcon?: string;
    }> = [];

    const times = defaultNotifyMinutes.length > 0 ? defaultNotifyMinutes : [540, 1080];
    const now = Date.now();

    // 1. Daily reminders (up to 25 slots)
    const activeReminders = reminders.filter((r) => r.status === "active").slice(0, 12);
    for (const r of activeReminders) {
      const rTimes = r.useDefaultTimes
        ? Array.from(new Set([...times, ...r.customNotifyMinutes]))
        : r.customNotifyMinutes.length > 0
          ? r.customNotifyMinutes
          : times;

      for (const mins of rTimes.slice(0, 2)) {
        notifications.push({
          id: 100000 + hashId(`${r.id}-${mins}`),
          title: `Reminder: ${r.title}`,
          body: r.description || "Daily reminder",
          schedule: { at: nextOccurrence(mins), every: "day" },
        });
      }

      if (r.deadline) {
        const dl = new Date(r.deadline);
        if (dl.getTime() > now + 30_000) {
          notifications.push({
            id: 300000 + hashId(`${r.id}-dl`),
            title: `⏰ Due now: ${r.title}`,
            body: r.description || "Deadline reached",
            schedule: { at: dl },
          });
        }
      }
    }

    // 2. Scheduled Tasks (at the first default reminder time on their due date)
    const morningMins = times[0] ?? 540;
    const activeTasks = tasks.filter(
      (t) => !t.completed && t.bucket === "DATE" && Boolean(t.dueDate)
    );
    for (const t of activeTasks.slice(0, 25)) {
      if (!t.dueDate) continue;
      const [y, m, d] = t.dueDate.split("-").map(Number);
      if (!y || !m || !d) continue;
      const targetDate = new Date(y, m - 1, d);
      const fireAt = nextOccurrence(morningMins, targetDate);
      if (fireAt.getTime() > now + 30_000) {
        notifications.push({
          id: 500000 + hashId(`${t.id}-${t.dueDate}`),
          title: `Task today: ${t.title}`,
          body: t.description || "Scheduled in To Do Reminder",
          schedule: { at: fireAt },
        });
      }
    }

    if (notifications.length > 0) {
      await LocalNotifications.schedule({ notifications: notifications.slice(0, 60) });
    }
  } catch (err) {
    console.warn("Failed to schedule local notifications:", err);
  }
}
