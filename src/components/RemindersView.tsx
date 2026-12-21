"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  DndContext,
  DragEndEvent,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import {
  SortableContext,
  arrayMove,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { AnimatePresence, motion } from "framer-motion";
import {
  AlertCircle,
  Bell,
  BellRing,
  CalendarClock,
  Check,
  CheckCircle2,
  Clock,
  Cloud,
  GripVertical,
  Plus,
  Repeat,
  RotateCcw,
  Settings2,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import type { ReminderItem, ReminderSettings } from "@/lib/reminders";
import {
  DEFAULT_REMINDER_SETTINGS,
  RETENTION_MS,
  formatDeadlineLabel,
  formatMinutes,
  getEffectiveNotifyTimes,
  getRetentionCountdown,
  isNearDeadline,
  isReminderOverdue,
  isReminderScheduled,
  isReminderToday,
  isReminderTomorrow,
} from "@/lib/reminders";
import { ReminderModal } from "./ReminderModal";
import { ReminderSettingsModal } from "./ReminderSettingsModal";

type FilterBucket = "today" | "upcoming" | "repeating" | "missed" | "completed" | "trash";

const STORAGE_KEY = "taskflow_reminders_v1";
const SETTINGS_KEY = "taskflow_reminder_settings_v1";
const SYNC_INTERVAL_MS = 60_000;
const PURGE_INTERVAL_MS = 60 * 60 * 1000;

function createId() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `rem-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function SortableReminderRow({
  reminder,
  defaultNotifyMinutes,
  now,
  onToggleComplete,
  onEdit,
  onTrash,
  onRestore,
  onDeleteForever,
  draggable,
}: {
  reminder: ReminderItem;
  defaultNotifyMinutes: number[];
  now: Date;
  onToggleComplete: (id: string) => void;
  onEdit: (r: ReminderItem) => void;
  onTrash: (id: string) => void;
  onRestore: (id: string) => void;
  onDeleteForever: (id: string) => void;
  draggable: boolean;
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: reminder.id, disabled: !draggable });

  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  const overdue = isReminderOverdue(reminder, now);
  const near = isNearDeadline(reminder, now);
  const notifyTimes = getEffectiveNotifyTimes(reminder, defaultNotifyMinutes);

  const countdown =
    reminder.status === "completed"
      ? getRetentionCountdown(reminder.completedAt, "Clears in", now)
      : reminder.status === "trashed"
        ? getRetentionCountdown(reminder.trashedAt, "Deletes in", now)
        : null;

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={`group relative flex items-start gap-3 rounded-xl border px-3.5 py-3 transition-all duration-150 ${
        isDragging
          ? "opacity-50 scale-[1.01] border-[#2F6FEB]/70 bg-[#2a2c38] shadow-xl z-20"
          : overdue
            ? "border-[#E53935]/45 bg-[#2a2124] hover:border-[#E53935]/70"
            : near
              ? "border-[#E53935]/30 bg-[#282326] hover:border-[#E53935]/50"
              : "border-[#343434] bg-[#252525] hover:bg-[#2a2a2a] hover:border-[#444]"
      }`}
    >
      {draggable && (
        <button
          type="button"
          {...attributes}
          {...listeners}
          className="mt-1 text-[#5c5c5c] hover:text-[#a8a8a8] cursor-grab active:cursor-grabbing shrink-0"
          aria-label="Drag to reorder"
        >
          <GripVertical className="h-4 w-4" />
        </button>
      )}

      {reminder.status === "active" ? (
        <motion.button
          type="button"
          whileTap={{ scale: 0.85 }}
          onClick={() => onToggleComplete(reminder.id)}
          className="mt-0.5 flex h-[19px] w-[19px] shrink-0 items-center justify-center rounded-full border transition-colors cursor-pointer"
          style={{
            borderColor: overdue || near ? "#E53935" : "#2F6FEB",
          }}
          aria-label="Mark reminder complete"
        >
          <Check className="h-3 w-3 opacity-0 group-hover:opacity-60 text-[#2EC2EF] transition-opacity" />
        </motion.button>
      ) : reminder.status === "completed" ? (
        <button
          type="button"
          onClick={() => onRestore(reminder.id)}
          className="mt-0.5 flex h-[19px] w-[19px] shrink-0 items-center justify-center rounded-full bg-[#2B7D50] text-white cursor-pointer"
          aria-label="Restore reminder"
          title="Click to restore"
        >
          <Check className="h-3 w-3 stroke-[3]" />
        </button>
      ) : (
        <Trash2 className="mt-1 h-4 w-4 shrink-0 text-[#ff7066]/80" />
      )}

      <div
        className="min-w-0 flex-1 cursor-pointer"
        onClick={() => reminder.status === "active" && onEdit(reminder)}
      >
        <div className="flex flex-wrap items-center gap-2">
          <p
            className={`text-[14px] font-medium leading-snug ${
              reminder.status === "completed"
                ? "line-through text-[#7e7e7e]"
                : reminder.status === "trashed"
                  ? "text-[#9a9a9a]"
                  : "text-[#f0f0f0]"
            }`}
          >
            {reminder.title}
          </p>
          {overdue && (
            <span className="inline-flex items-center gap-1 rounded-full bg-[#E53935]/18 px-2 py-0.5 text-[10.5px] font-semibold text-[#ff7066]">
              Overdue
            </span>
          )}
          {near && !overdue && (
            <span className="inline-flex items-center gap-1 rounded-full bg-[#E53935]/14 px-2 py-0.5 text-[10.5px] font-semibold text-[#ff9994]">
              Due soon
            </span>
          )}
          {!reminder.useDefaultTimes && reminder.status === "active" && (
            <span className="inline-flex items-center gap-1 rounded-full bg-[#CFF3E7]/15 px-2 py-0.5 text-[10.5px] font-medium text-[#CFF3E7]">
              <Repeat className="h-2.5 w-2.5" />
              Custom
            </span>
          )}
        </div>

        {reminder.description && (
          <p className="mt-0.5 text-[12px] text-[#8d8d8d] line-clamp-2">
            {reminder.description}
          </p>
        )}

        <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px]">
          {reminder.deadline && (
            <span
              className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-medium ${
                overdue
                  ? "bg-[#E53935]/15 text-[#ff7066]"
                  : near
                    ? "bg-[#FFF48D]/15 text-[#FFF48D]"
                    : "bg-[#303030] text-[#c4c4c4]"
              }`}
            >
              <CalendarClock className="h-3 w-3" />
              {formatDeadlineLabel(reminder.deadline, now)}
            </span>
          )}

          {reminder.status === "active" &&
            notifyTimes.slice(0, 3).map((m) => (
              <span
                key={m}
                className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 font-medium ${
                  reminder.customNotifyMinutes.includes(m)
                    ? "bg-[#FFF48D]/15 text-[#FFF48D]"
                    : "bg-[#B4C0FC]/15 text-[#B4C0FC]"
                }`}
              >
                <Clock className="h-2.5 w-2.5" />
                {formatMinutes(m)}
              </span>
            ))}

          {countdown && (
            <span className="inline-flex items-center gap-1 rounded-md bg-[#323232] px-2 py-0.5 text-[#a0a0a0]">
              {countdown}
            </span>
          )}
        </div>
      </div>

      {/* Actions */}
      <div className="flex items-center gap-1 shrink-0">
        {reminder.status === "active" ? (
          <button
            type="button"
            onClick={() => onTrash(reminder.id)}
            className="opacity-0 group-hover:opacity-100 rounded-md p-1.5 text-[#7e7e7e] hover:text-[#ff7066] hover:bg-[#383838] transition-all cursor-pointer"
            aria-label="Move to trash"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        ) : (
          <>
            <button
              type="button"
              onClick={() => onRestore(reminder.id)}
              className="inline-flex items-center gap-1 rounded-md border border-[#3a3a3a] bg-[#2e2e2e] px-2 py-1 text-[11px] font-medium text-[#d8d8d8] hover:bg-[#383838] cursor-pointer"
            >
              <RotateCcw className="h-3 w-3" />
              Restore
            </button>
            <button
              type="button"
              onClick={() => onDeleteForever(reminder.id)}
              className="rounded-md p-1.5 text-[#8a8a8a] hover:text-[#ff7066] hover:bg-[#E53935]/15 cursor-pointer"
              aria-label="Delete permanently"
              title="Delete permanently"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </>
        )}
      </div>
    </div>
  );
}

export function RemindersView() {
  const [reminders, setReminders] = useState<ReminderItem[]>([]);
  const [settings, setSettings] = useState<ReminderSettings>(DEFAULT_REMINDER_SETTINGS);
  const [hydrated, setHydrated] = useState(false);
  const [filter, setFilter] = useState<FilterBucket>("today");
  const [quickTitle, setQuickTitle] = useState("");
  const [now, setNow] = useState(() => new Date());

  const [modalOpen, setModalOpen] = useState(false);
  const [modalMode, setModalMode] = useState<"create" | "edit">("create");
  const [editingReminder, setEditingReminder] = useState<ReminderItem | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [notifPerm, setNotifPerm] = useState<NotificationPermission | "unsupported">("default");

  const dirtyIdsRef = useRef<Set<string>>(new Set());
  const deletedIdsRef = useRef<Set<string>>(new Set());
  const remindersRef = useRef<ReminderItem[]>([]);
  const lastFiredRef = useRef<Set<string>>(new Set());
  const [dirtyCount, setDirtyCount] = useState(0);
  const [syncing, setSyncing] = useState(false);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } })
  );

  useEffect(() => {
    remindersRef.current = reminders;
    if (hydrated) {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(reminders));
      } catch {
        // Ignore quota errors
      }
    }
  }, [reminders, hydrated]);

  useEffect(() => {
    if (hydrated) {
      try {
        localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
      } catch {
        // Ignore quota errors
      }
    }
  }, [settings, hydrated]);

  useEffect(() => {
    if (typeof window !== "undefined" && "Notification" in window) {
      setNotifPerm(Notification.permission);
    } else {
      setNotifPerm("unsupported");
    }
  }, []);

  const updateDirtyCount = useCallback(() => {
    setDirtyCount(dirtyIdsRef.current.size + deletedIdsRef.current.size);
  }, []);

  const markDirty = useCallback(
    (ids: string[]) => {
      for (const id of ids) {
        dirtyIdsRef.current.add(id);
        deletedIdsRef.current.delete(id);
      }
      updateDirtyCount();
    },
    [updateDirtyCount]
  );

  const markDeleted = useCallback(
    (id: string) => {
      dirtyIdsRef.current.delete(id);
      deletedIdsRef.current.add(id);
      updateDirtyCount();
    },
    [updateDirtyCount]
  );

  // Auto-purge completed/trashed items older than 24h
  const runAutoPurge = useCallback(() => {
    const cutoff = Date.now() - RETENTION_MS;
    const purgedIds: string[] = [];
    setReminders((prev) =>
      prev.filter((r) => {
        if (r.status === "completed" && r.completedAt && new Date(r.completedAt).getTime() < cutoff) {
          purgedIds.push(r.id);
          return false;
        }
        if (r.status === "trashed" && r.trashedAt && new Date(r.trashedAt).getTime() < cutoff) {
          purgedIds.push(r.id);
          return false;
        }
        return true;
      })
    );
    if (purgedIds.length > 0) {
      for (const id of purgedIds) markDeleted(id);
    }
  }, [markDeleted]);

  // Initial load from localStorage + GET /api/reminders
  useEffect(() => {
    try {
      const cached = localStorage.getItem(STORAGE_KEY);
      if (cached) {
        const parsed = JSON.parse(cached) as ReminderItem[];
        if (Array.isArray(parsed)) setReminders(parsed);
      }
      const cachedSettings = localStorage.getItem(SETTINGS_KEY);
      if (cachedSettings) {
        setSettings({ ...DEFAULT_REMINDER_SETTINGS, ...JSON.parse(cachedSettings) });
      }
    } catch {
      // Ignore parse errors
    }

    fetch("/api/reminders")
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { reminders: ReminderItem[] } | null) => {
        if (
          data?.reminders &&
          dirtyIdsRef.current.size === 0 &&
          deletedIdsRef.current.size === 0
        ) {
          setReminders(data.reminders);
        }
      })
      .catch(() => {})
      .finally(() => {
        setHydrated(true);
        runAutoPurge();
      });
  }, [runAutoPurge]);

  const flushSync = useCallback(
    async (keepalive = false) => {
      const dirtyIds = Array.from(dirtyIdsRef.current);
      const deletedIds = Array.from(deletedIdsRef.current);
      if (dirtyIds.length === 0 && deletedIds.length === 0) return;

      const map = new Map(remindersRef.current.map((r) => [r.id, r]));
      const upserts = dirtyIds
        .map((id) => map.get(id))
        .filter((r): r is ReminderItem => Boolean(r));

      if (!keepalive) setSyncing(true);
      try {
        const res = await fetch("/api/reminders/sync", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ upserts, deletedIds }),
          keepalive,
        });
        if (!res.ok) throw new Error("Sync failed");
        for (const id of dirtyIds) dirtyIdsRef.current.delete(id);
        for (const id of deletedIds) deletedIdsRef.current.delete(id);
        updateDirtyCount();
      } catch {
        // Retry next cycle
      } finally {
        if (!keepalive) setSyncing(false);
      }
    },
    [updateDirtyCount]
  );

  // Periodic 60s sync, 1h auto-purge, and 30s clock/notification checker
  useEffect(() => {
    const syncTimer = setInterval(() => void flushSync(), SYNC_INTERVAL_MS);
    const purgeTimer = setInterval(runAutoPurge, PURGE_INTERVAL_MS);
    const clockTimer = setInterval(() => {
      const current = new Date();
      setNow(current);

      const minsNow = current.getHours() * 60 + current.getMinutes();
      const dateStamp = `${current.getFullYear()}-${current.getMonth() + 1}-${current.getDate()}`;
      const todayIso = current.toISOString().slice(0, 10);

      for (const r of remindersRef.current) {
        if (r.status !== "active") continue;
        if (r.notifyStartDate && todayIso < r.notifyStartDate) continue;

        const times = getEffectiveNotifyTimes(r, settings.defaultNotifyMinutes);
        if (times.includes(minsNow)) {
          const fireKey = `${r.id}-${dateStamp}-${minsNow}`;
          if (!lastFiredRef.current.has(fireKey)) {
            lastFiredRef.current.add(fireKey);
            const urgent = isNearDeadline(r, current) || isReminderOverdue(r, current);
            toast(r.title, {
              description: urgent
                ? "Deadline within 24 hours"
                : r.description || "Reminder",
              icon: <BellRing className={`h-4 w-4 ${urgent ? "text-[#E53935]" : "text-[#2EC2EF]"}`} />,
            });
            if (typeof window !== "undefined" && "Notification" in window && Notification.permission === "granted") {
              new Notification(r.title, {
                body: urgent ? "Deadline within 24 hours" : r.description || "Reminder",
                silent: settings.reminderSound === "Silent",
              });
            }
          }
        }
      }
    }, 30_000);

    const onHide = () => {
      if (document.visibilityState === "hidden") void flushSync(true);
    };
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("beforeunload", () => void flushSync(true));

    return () => {
      clearInterval(syncTimer);
      clearInterval(purgeTimer);
      clearInterval(clockTimer);
      document.removeEventListener("visibilitychange", onHide);
    };
  }, [flushSync, runAutoPurge, settings.defaultNotifyMinutes, settings.reminderSound]);

  const requestAlerts = async () => {
    if (typeof window === "undefined" || !("Notification" in window)) {
      toast("Browser notifications aren't supported here.");
      return;
    }
    const result = await Notification.requestPermission();
    setNotifPerm(result);
    if (result === "granted") {
      toast("Reminder notifications enabled!");
    }
  };

  // CRUD
  const saveReminder = useCallback(
    (data: {
      id?: string;
      title: string;
      description: string | null;
      deadline: string | null;
      notifyStartDate: string | null;
      useDefaultTimes: boolean;
      customNotifyMinutes: number[];
    }) => {
      const stamp = new Date().toISOString();
      if (data.id) {
        setReminders((prev) =>
          prev.map((r) =>
            r.id === data.id
              ? {
                  ...r,
                  title: data.title.trim(),
                  description: data.description,
                  deadline: data.deadline,
                  notifyStartDate: data.notifyStartDate,
                  useDefaultTimes: data.useDefaultTimes,
                  customNotifyMinutes: data.customNotifyMinutes,
                  updatedAt: stamp,
                }
              : r
          )
        );
        markDirty([data.id]);
        return;
      }

      const maxOrder = remindersRef.current
        .filter((r) => r.status === "active")
        .reduce((max, r) => Math.max(max, r.sortOrder), -1);

      const newItem: ReminderItem = {
        id: createId(),
        title: data.title.trim(),
        description: data.description,
        deadline: data.deadline,
        customNotifyMinutes: data.customNotifyMinutes,
        useDefaultTimes: data.useDefaultTimes,
        status: "active",
        completedAt: null,
        trashedAt: null,
        sortOrder: maxOrder + 1,
        notifyStartDate: data.notifyStartDate,
        createdAt: stamp,
        updatedAt: stamp,
      };
      setReminders((prev) => [...prev, newItem]);
      markDirty([newItem.id]);
    },
    [markDirty]
  );

  const handleQuickAdd = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = quickTitle.trim();
    if (!trimmed) return;
    saveReminder({
      title: trimmed,
      description: null,
      deadline: null,
      notifyStartDate: null,
      useDefaultTimes: true,
      customNotifyMinutes: [],
    });
    setQuickTitle("");
  };

  const completeReminder = useCallback(
    (id: string) => {
      const stamp = new Date().toISOString();
      setReminders((prev) =>
        prev.map((r) =>
          r.id === id
            ? { ...r, status: "completed", completedAt: stamp, trashedAt: null, updatedAt: stamp }
            : r
        )
      );
      markDirty([id]);
      toast("Reminder completed", {
        duration: 4000,
        icon: <CheckCircle2 className="h-4 w-4 text-[#2B7D50]" />,
        action: {
          label: "Undo",
          onClick: () => {
            setReminders((prev) =>
              prev.map((r) =>
                r.id === id
                  ? { ...r, status: "active", completedAt: null, trashedAt: null, updatedAt: new Date().toISOString() }
                  : r
              )
            );
            markDirty([id]);
          },
        },
      });
    },
    [markDirty]
  );

  const trashReminder = useCallback(
    (id: string) => {
      const stamp = new Date().toISOString();
      setReminders((prev) =>
        prev.map((r) =>
          r.id === id
            ? { ...r, status: "trashed", trashedAt: stamp, updatedAt: stamp }
            : r
        )
      );
      markDirty([id]);
      toast("Moved to trash (deletes in 24h)", {
        action: {
          label: "Undo",
          onClick: () => {
            setReminders((prev) =>
              prev.map((r) =>
                r.id === id
                  ? { ...r, status: "active", trashedAt: null, updatedAt: new Date().toISOString() }
                  : r
              )
            );
            markDirty([id]);
          },
        },
      });
    },
    [markDirty]
  );

  const restoreReminder = useCallback(
    (id: string) => {
      const maxOrder = remindersRef.current
        .filter((r) => r.status === "active")
        .reduce((max, r) => Math.max(max, r.sortOrder), -1);
      setReminders((prev) =>
        prev.map((r) =>
          r.id === id
            ? {
                ...r,
                status: "active",
                completedAt: null,
                trashedAt: null,
                sortOrder: maxOrder + 1,
                updatedAt: new Date().toISOString(),
              }
            : r
        )
      );
      markDirty([id]);
      toast("Reminder restored");
    },
    [markDirty]
  );

  const deleteForever = useCallback(
    (id: string) => {
      setReminders((prev) => prev.filter((r) => r.id !== id));
      markDeleted(id);
      toast("Permanently deleted");
    },
    [markDeleted]
  );

  // Buckets
  const buckets = useMemo(() => {
    const sorted = [...reminders].sort((a, b) => a.sortOrder - b.sortOrder);
    const active = sorted.filter((r) => r.status === "active");
    return {
      today: active.filter((r) => isReminderToday(r, now) || !r.deadline),
      tomorrow: active.filter((r) => isReminderTomorrow(r, now)),
      upcoming: active.filter((r) => isReminderScheduled(r, now)),
      repeating: active.filter((r) => !r.useDefaultTimes),
      missed: active.filter((r) => isReminderOverdue(r, now)),
      completed: sorted.filter((r) => r.status === "completed"),
      trash: sorted.filter((r) => r.status === "trashed"),
    };
  }, [reminders, now]);

  const activeList = buckets[filter];

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    if (filter === "completed" || filter === "trash") return;

    const oldIndex = activeList.findIndex((r) => r.id === active.id);
    const newIndex = activeList.findIndex((r) => r.id === over.id);
    if (oldIndex === -1 || newIndex === -1) return;

    const reordered = arrayMove(activeList, oldIndex, newIndex);
    const orderMap = new Map<string, number>();
    reordered.forEach((r, idx) => orderMap.set(r.id, idx));

    const stamp = new Date().toISOString();
    setReminders((prev) =>
      prev.map((r) =>
        orderMap.has(r.id) ? { ...r, sortOrder: orderMap.get(r.id)!, updatedAt: stamp } : r
      )
    );
    markDirty(reordered.map((r) => r.id));
  };

  const statTiles: Array<{
    key: FilterBucket;
    label: string;
    count: number;
    icon: React.ReactNode;
    accent: string;
    tint: string;
  }> = [
    {
      key: "today",
      label: "Today",
      count: buckets.today.length,
      icon: <Bell className="h-4 w-4" />,
      accent: "#B4C0FC",
      tint: "bg-[#B4C0FC]/12 border-[#B4C0FC]/25",
    },
    {
      key: "upcoming",
      label: "Upcoming",
      count: buckets.upcoming.length,
      icon: <CalendarClock className="h-4 w-4" />,
      accent: "#FFF48D",
      tint: "bg-[#FFF48D]/10 border-[#FFF48D]/25",
    },
    {
      key: "repeating",
      label: "Repeating",
      count: buckets.repeating.length,
      icon: <Repeat className="h-4 w-4" />,
      accent: "#CFF3E7",
      tint: "bg-[#CFF3E7]/10 border-[#CFF3E7]/25",
    },
    {
      key: "missed",
      label: "Missed",
      count: buckets.missed.length,
      icon: <AlertCircle className="h-4 w-4" />,
      accent: "#FFC3F5",
      tint: "bg-[#FFC3F5]/10 border-[#FFC3F5]/25",
    },
  ];

  return (
    <div className="mx-auto flex h-full w-full max-w-4xl flex-col px-5 pb-6 overflow-hidden">
      {/* Toolbar */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-[19px] font-bold tracking-[-0.02em] text-white">
            Reminders
          </h2>
          <p className="text-[12px] text-[#8a8a8a]">
            Default pings: {settings.defaultNotifyMinutes.map(formatMinutes).join(", ") || "None"} · Auto-purge after 24h
          </p>
        </div>

        <div className="flex items-center gap-2">
          {dirtyCount > 0 && (
            <button
              type="button"
              onClick={() => void flushSync()}
              className="inline-flex items-center gap-1.5 rounded-md border border-[#eb8909]/35 bg-[#eb8909]/10 px-2.5 py-1 text-[11.5px] text-[#ffaa33] cursor-pointer"
            >
              <Cloud className="h-3 w-3" />
              {syncing ? "Syncing…" : `${dirtyCount} unsaved`}
            </button>
          )}

          {notifPerm !== "granted" && notifPerm !== "unsupported" && (
            <button
              type="button"
              onClick={() => void requestAlerts()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#2EC2EF]/35 bg-[#2EC2EF]/10 px-2.5 py-1.5 text-[12px] font-medium text-[#2EC2EF] hover:bg-[#2EC2EF]/20 transition-colors cursor-pointer"
            >
              <BellRing className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Enable alerts</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setSettingsOpen(true)}
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#343434] bg-[#252525] text-[#bcbcbc] hover:text-white hover:bg-[#303030] transition-colors cursor-pointer"
            aria-label="Reminder settings"
          >
            <Settings2 className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={() => {
              setEditingReminder(null);
              setModalMode("create");
              setModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#2F6FEB] px-3 py-1.5 text-[12.5px] font-semibold text-white hover:bg-[#3d7bf0] transition-colors cursor-pointer"
          >
            <Plus className="h-4 w-4 stroke-[2.5]" />
            <span>New reminder</span>
          </button>
        </div>
      </div>

      {/* 4 Filter Stat Tiles */}
      <div className="mb-4 grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        {statTiles.map((tile) => {
          const active = filter === tile.key;
          return (
            <button
              key={tile.key}
              type="button"
              onClick={() => setFilter(tile.key)}
              className={`flex flex-col justify-between rounded-xl border p-3 text-left transition-all cursor-pointer ${
                active
                  ? `${tile.tint} ring-1 ring-white/25`
                  : "border-[#313131] bg-[#242424] hover:bg-[#2a2a2a]"
              }`}
            >
              <div className="flex items-center justify-between">
                <span style={{ color: tile.accent }}>{tile.icon}</span>
                <span className="text-[20px] font-bold text-white tabular-nums leading-none">
                  {tile.count}
                </span>
              </div>
              <span className="mt-2 text-[12.5px] font-medium text-[#d4d4d4]">
                {tile.label}
              </span>
            </button>
          );
        })}
      </div>

      {/* Secondary tabs for Completed & Trash */}
      <div className="mb-3 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          {(["completed", "trash"] as const).map((tab) => {
            const active = filter === tab;
            const count = buckets[tab].length;
            return (
              <button
                key={tab}
                type="button"
                onClick={() => setFilter(active ? "today" : tab)}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[12px] font-medium transition-colors cursor-pointer ${
                  active
                    ? "border-[#4c4c4c] bg-[#333333] text-white"
                    : "border-[#303030] bg-[#232323] text-[#8d8d8d] hover:text-[#d0d0d0]"
                }`}
              >
                {tab === "completed" ? (
                  <CheckCircle2 className="h-3.5 w-3.5 text-[#2B7D50]" />
                ) : (
                  <Trash2 className="h-3.5 w-3.5 text-[#ff7066]" />
                )}
                <span className="capitalize">{tab}</span>
                <span className="text-[#787878] tabular-nums">{count}</span>
              </button>
            );
          })}
        </div>

        {(filter === "completed" || filter === "trash") && (
          <button
            type="button"
            onClick={() => setFilter("today")}
            className="text-[12px] text-[#8a8a8a] hover:text-white cursor-pointer"
          >
            Back to active
          </button>
        )}
      </div>

      {/* Quick Inline Add (active views only) */}
      {filter !== "completed" && filter !== "trash" && (
        <form onSubmit={handleQuickAdd} className="mb-3 flex items-center gap-2">
          <div className="flex flex-1 items-center gap-2 rounded-xl border border-[#353535] bg-[#242424] px-3 py-2 focus-within:border-[#2F6FEB]/70 transition-colors">
            <Plus className="h-4 w-4 text-[#2F6FEB] shrink-0" />
            <input
              type="text"
              value={quickTitle}
              onChange={(e) => setQuickTitle(e.target.value)}
              placeholder="Quick add a reminder (uses default ping times)…"
              className="w-full bg-transparent text-[13.5px] text-white placeholder-[#707070] outline-none"
            />
          </div>
          {quickTitle.trim() && (
            <button
              type="submit"
              className="rounded-xl bg-[#2F6FEB] px-3.5 py-2 text-[12.5px] font-semibold text-white hover:bg-[#3d7bf0] cursor-pointer"
            >
              Add
            </button>
          )}
        </form>
      )}

      {/* List */}
      <div className="custom-scrollbar flex-1 overflow-y-auto space-y-2 pr-0.5">
        <DndContext
          sensors={sensors}
          collisionDetection={closestCenter}
          onDragEnd={handleDragEnd}
        >
          <SortableContext
            items={activeList.map((r) => r.id)}
            strategy={verticalListSortingStrategy}
          >
            <AnimatePresence initial={false}>
              {activeList.map((r) => (
                <motion.div
                  key={r.id}
                  layout
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.96, transition: { duration: 0.14 } }}
                  transition={{ duration: 0.15 }}
                >
                  <SortableReminderRow
                    reminder={r}
                    defaultNotifyMinutes={settings.defaultNotifyMinutes}
                    now={now}
                    onToggleComplete={completeReminder}
                    onEdit={(rem) => {
                      setEditingReminder(rem);
                      setModalMode("edit");
                      setModalOpen(true);
                    }}
                    onTrash={trashReminder}
                    onRestore={restoreReminder}
                    onDeleteForever={deleteForever}
                    draggable={filter !== "completed" && filter !== "trash"}
                  />
                </motion.div>
              ))}
            </AnimatePresence>
          </SortableContext>
        </DndContext>

        {activeList.length === 0 && (
          <div className="rounded-xl border border-dashed border-[#343434] py-10 text-center">
            <p className="text-[13px] text-[#727272]">
              No reminders in <span className="capitalize text-[#a0a0a0]">{filter}</span>
            </p>
          </div>
        )}

        {/* Tomorrow section below Today (per spec 1.2) */}
        {filter === "today" && buckets.tomorrow.length > 0 && (
          <div className="pt-4 space-y-2">
            <h3 className="px-1 text-[12px] font-semibold uppercase tracking-wider text-[#8a8a8a]">
              Tomorrow ({buckets.tomorrow.length})
            </h3>
            {buckets.tomorrow.map((r) => (
              <SortableReminderRow
                key={`tm-${r.id}`}
                reminder={r}
                defaultNotifyMinutes={settings.defaultNotifyMinutes}
                now={now}
                onToggleComplete={completeReminder}
                onEdit={(rem) => {
                  setEditingReminder(rem);
                  setModalMode("edit");
                  setModalOpen(true);
                }}
                onTrash={trashReminder}
                onRestore={restoreReminder}
                onDeleteForever={deleteForever}
                draggable={false}
              />
            ))}
          </div>
        )}
      </div>

      {/* Modals */}
      <ReminderModal
        open={modalOpen}
        mode={modalMode}
        initialReminder={editingReminder}
        defaultNotifyMinutes={settings.defaultNotifyMinutes}
        onClose={() => setModalOpen(false)}
        onSave={saveReminder}
        onTrash={trashReminder}
      />

      <ReminderSettingsModal
        open={settingsOpen}
        settings={settings}
        onClose={() => setSettingsOpen(false)}
        onUpdate={setSettings}
      />
    </div>
  );
}
