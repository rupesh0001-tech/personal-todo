"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  DndContext,
  DragEndEvent,
  MouseSensor,
  TouchSensor,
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
  CalendarClock,
  Check,
  CheckCircle2,
  Clock,
  Cloud,
  Plus,
  RotateCcw,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import type { ReminderItem } from "@/lib/reminders";
import {
  RETENTION_MS,
  formatDeadlineLabel,
  formatMinutes,
  getRetentionCountdown,
  isNearDeadline,
  isReminderOverdue,
} from "@/lib/reminders";
import {
  playAddSound,
  playCompleteSound,
  playDeleteSound,
  playDropSound,
  playRestoreSound,
  playToggleSound,
} from "@/lib/sounds";
import { ReminderModal } from "./ReminderModal";
import { apiUrl } from "@/lib/api";

type ListTab = "active" | "completed" | "trash";

const STORAGE_KEY = "taskflow_reminders_v1";
const DEFAULT_NOTIFY_MINUTES = [540, 1080];
const SYNC_DEBOUNCE_MS = 600;
const PURGE_INTERVAL_MS = 60 * 60 * 1000;

function createId() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `rem-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function SortableReminderRow({
  reminder,
  now,
  onToggleComplete,
  onEdit,
  onTrash,
  onRestore,
  onDeleteForever,
  draggable,
}: {
  reminder: ReminderItem;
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
      {...(draggable ? attributes : {})}
      {...(draggable ? listeners : {})}
      className={`group relative flex items-start gap-3 rounded-xl border px-3.5 py-3 transition-all duration-150 select-none ${
        draggable ? "cursor-grab active:cursor-grabbing touch-manipulation" : ""
      } ${
        isDragging
          ? "opacity-50 scale-[1.01] border-[#dc4c3e]/70 bg-[#2c2525] shadow-xl z-20"
          : overdue
            ? "border-[#dc4c3e]/40 bg-[#292124] hover:border-[#dc4c3e]/65"
            : "border-[#353535] bg-[#262626] hover:bg-[#2c2c2c] hover:border-[#464646]"
      }`}
    >

      {reminder.status === "active" ? (
        <motion.button
          type="button"
          whileTap={{ scale: 0.85 }}
          onClick={() => onToggleComplete(reminder.id)}
          className="mt-0.5 flex h-[19px] w-[19px] shrink-0 items-center justify-center rounded-full border transition-colors cursor-pointer"
          style={{
            borderColor: overdue || near ? "#dc4c3e" : "#5c5c5c",
          }}
          aria-label="Mark reminder complete"
        >
          <Check className="h-3 w-3 opacity-0 group-hover:opacity-70 text-[#ececec] transition-opacity" />
        </motion.button>
      ) : reminder.status === "completed" ? (
        <button
          type="button"
          onClick={() => onRestore(reminder.id)}
          className="mt-0.5 flex h-[19px] w-[19px] shrink-0 items-center justify-center rounded-full bg-[#25b84c] text-white cursor-pointer"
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
            <span className="inline-flex items-center rounded-full bg-[#dc4c3e]/18 px-2 py-0.5 text-[10.5px] font-semibold text-[#ff7066]">
              Overdue
            </span>
          )}
          {near && !overdue && (
            <span className="inline-flex items-center rounded-full bg-[#dc4c3e]/14 px-2 py-0.5 text-[10.5px] font-semibold text-[#ff9994]">
              Due soon
            </span>
          )}
        </div>

        {reminder.description && (
          <p className="mt-0.5 text-[12px] text-[#8d8d8d] line-clamp-2">
            {reminder.description}
          </p>
        )}

        {(reminder.deadline || reminder.customNotifyMinutes.length > 0 || countdown) && (
          <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px]">
            {reminder.deadline && (
              <span
                className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-medium ${
                  overdue
                    ? "bg-[#dc4c3e]/15 text-[#ff7066]"
                    : near
                      ? "bg-[#eb8909]/15 text-[#ffaa33]"
                      : "bg-[#303030] text-[#c8c8c8]"
                }`}
              >
                <CalendarClock className="h-3 w-3" />
                {formatDeadlineLabel(reminder.deadline, now)}
              </span>
            )}

            {reminder.status === "active" &&
              reminder.customNotifyMinutes.slice(0, 2).map((m) => (
                <span
                  key={m}
                  className="inline-flex items-center gap-1 rounded-md bg-[#303030] px-1.5 py-0.5 font-medium text-[#b8b8b8]"
                >
                  <Clock className="h-2.5 w-2.5" />
                  {formatMinutes(m)}
                </span>
              ))}

            {countdown && (
              <span className="inline-flex items-center rounded-md bg-[#323232] px-2 py-0.5 text-[#a0a0a0]">
                {countdown}
              </span>
            )}
          </div>
        )}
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

export function RemindersView({
  openCreateSignal = 0,
  defaultNotifyMinutes = DEFAULT_NOTIFY_MINUTES,
}: {
  openCreateSignal?: number;
  defaultNotifyMinutes?: number[];
}) {
  const [reminders, setReminders] = useState<ReminderItem[]>([]);
  const [hydrated, setHydrated] = useState(false);
  const [tab, setTab] = useState<ListTab>("active");
  const [quickTitle, setQuickTitle] = useState("");
  const [now, setNow] = useState(() => new Date());

  const [modalOpen, setModalOpen] = useState(false);
  const [modalMode, setModalMode] = useState<"create" | "edit">("create");
  const [editingReminder, setEditingReminder] = useState<ReminderItem | null>(null);

  const dirtyIdsRef = useRef<Set<string>>(new Set());
  const deletedIdsRef = useRef<Set<string>>(new Set());
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const remindersRef = useRef<ReminderItem[]>([]);
  const [dirtyCount, setDirtyCount] = useState(0);
  const [syncing, setSyncing] = useState(false);

  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 180, tolerance: 8 } })
  );

  // Open create modal when navbar '+' -> 'New Reminder' is clicked
  const lastSignalRef = useRef(openCreateSignal);
  useEffect(() => {
    if (openCreateSignal > lastSignalRef.current) {
      lastSignalRef.current = openCreateSignal;
      setEditingReminder(null);
      setModalMode("create");
      setModalOpen(true);
    }
  }, [openCreateSignal]);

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

  useEffect(() => {
    try {
      const cached = localStorage.getItem(STORAGE_KEY);
      if (cached) {
        const parsed = JSON.parse(cached) as ReminderItem[];
        if (Array.isArray(parsed)) setReminders(parsed);
      }
    } catch {
      // Ignore parse errors
    }

    fetch(apiUrl("/api/reminders"))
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
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }
      const dirtyIds = Array.from(dirtyIdsRef.current);
      const deletedIds = Array.from(deletedIdsRef.current);
      if (dirtyIds.length === 0 && deletedIds.length === 0) return;

      const map = new Map(remindersRef.current.map((r) => [r.id, r]));
      const upserts = dirtyIds
        .map((id) => map.get(id))
        .filter((r): r is ReminderItem => Boolean(r));

      if (!keepalive) setSyncing(true);
      try {
        const res = await fetch(apiUrl("/api/reminders/sync"), {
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
        // Retry automatically on reconnect or next edit
      } finally {
        if (!keepalive) setSyncing(false);
      }
    },
    [updateDirtyCount]
  );

  // Event-driven 600ms debounced sync (zero polling!)
  useEffect(() => {
    if (dirtyCount === 0) return;
    if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
    debounceTimerRef.current = setTimeout(() => {
      void flushSync();
    }, SYNC_DEBOUNCE_MS);
    return () => {
      if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
    };
  }, [dirtyCount, reminders, flushSync]);

  useEffect(() => {
    const purgeTimer = setInterval(runAutoPurge, PURGE_INTERVAL_MS);
    const clockTimer = setInterval(() => setNow(new Date()), 60_000);

    const onHide = () => {
      if (document.visibilityState === "hidden") void flushSync(true);
    };
    const onUnload = () => void flushSync(true);
    const onOnline = () => void flushSync();

    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("beforeunload", onUnload);
    window.addEventListener("online", onOnline);

    return () => {
      if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
      clearInterval(purgeTimer);
      clearInterval(clockTimer);
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("beforeunload", onUnload);
      window.removeEventListener("online", onOnline);
    };
  }, [flushSync, runAutoPurge]);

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
        playDropSound();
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
      setTab("active");
      playAddSound();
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
      playCompleteSound();
      toast("Reminder completed", {
        duration: 4000,
        icon: <CheckCircle2 className="h-4 w-4 text-[#25b84c]" />,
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
            playRestoreSound();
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
      playDeleteSound();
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
            playRestoreSound();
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
      playRestoreSound();
      toast("Reminder restored");
    },
    [markDirty]
  );

  const deleteForever = useCallback(
    (id: string) => {
      setReminders((prev) => prev.filter((r) => r.id !== id));
      markDeleted(id);
      playDeleteSound();
      toast("Permanently deleted");
    },
    [markDeleted]
  );

  // Unified lists — NO Today/Upcoming segregation!
  const lists = useMemo(() => {
    const sorted = [...reminders].sort((a, b) => a.sortOrder - b.sortOrder);
    return {
      active: sorted.filter((r) => r.status === "active"),
      completed: sorted.filter((r) => r.status === "completed"),
      trash: sorted.filter((r) => r.status === "trashed"),
    };
  }, [reminders]);

  const displayedList = lists[tab];

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id || tab !== "active") return;

    const oldIndex = lists.active.findIndex((r) => r.id === active.id);
    const newIndex = lists.active.findIndex((r) => r.id === over.id);
    if (oldIndex === -1 || newIndex === -1) return;

    const reordered = arrayMove(lists.active, oldIndex, newIndex);
    const orderMap = new Map<string, number>();
    reordered.forEach((r, idx) => orderMap.set(r.id, idx));

    const stamp = new Date().toISOString();
    setReminders((prev) =>
      prev.map((r) =>
        orderMap.has(r.id) ? { ...r, sortOrder: orderMap.get(r.id)!, updatedAt: stamp } : r
      )
    );
    markDirty(reordered.map((r) => r.id));
    playDropSound();
  };

  return (
    <div className="mx-auto flex h-full w-full max-w-3xl flex-col px-5 pt-2 pb-6 overflow-hidden">
      {/* Clean Header */}
      <div className="mb-3 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <h2 className="text-[19px] font-bold tracking-[-0.02em] text-white">
            Reminders
          </h2>
          <span className="rounded-md bg-[#2a2a2a] px-2 py-0.5 text-[12px] font-medium text-[#9a9a9a] tabular-nums">
            {lists.active.length}
          </span>
        </div>

        <div className="flex items-center gap-2">
          {dirtyCount > 0 && (
            <button
              type="button"
              onClick={() => void flushSync()}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#eb8909]/35 bg-[#eb8909]/10 px-2.5 text-[11.5px] text-[#ffaa33] cursor-pointer"
            >
              <Cloud className="h-3 w-3" />
              {syncing ? "Syncing…" : `${dirtyCount} unsaved`}
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              playToggleSound();
              setEditingReminder(null);
              setModalMode("create");
              setModalOpen(true);
            }}
            aria-label="Add reminder"
            title="Add reminder"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-[#dc4c3e] text-white hover:bg-[#e5594c] shadow-[0_2px_10px_rgba(220,76,62,0.3)] transition-colors cursor-pointer"
          >
            <Plus className="h-4 w-4 stroke-[2.5]" />
          </button>
        </div>
      </div>

      {/* Quick Inline Add Bar (the part the user loves!) */}
      <form onSubmit={handleQuickAdd} className="mb-3 flex items-center gap-2">
        <div className="flex h-10 flex-1 items-center gap-2 rounded-xl border border-[#353535] bg-[#262626] px-3 focus-within:border-[#dc4c3e]/70 transition-colors">
          <Plus className="h-4 w-4 text-[#dc4c3e] shrink-0" />
          <input
            type="text"
            value={quickTitle}
            onChange={(e) => setQuickTitle(e.target.value)}
            placeholder="Quick add a reminder..."
            className="w-full bg-transparent text-[13.5px] text-[#ececec] placeholder-[#707070] outline-none"
          />
        </div>
        {quickTitle.trim() && (
          <motion.button
            initial={{ opacity: 0, scale: 0.92 }}
            animate={{ opacity: 1, scale: 1 }}
            type="submit"
            className="inline-flex h-10 items-center justify-center rounded-xl bg-[#dc4c3e] px-4 text-[13px] font-semibold text-white hover:bg-[#e5594c] shadow-[0_2px_10px_rgba(220,76,62,0.3)] transition-colors cursor-pointer"
          >
            Add
          </motion.button>
        )}
      </form>

      {/* Simple Active / Completed / Trash tabs */}
      <div className="mb-3 flex items-center gap-1.5">
        {(["active", "completed", "trash"] as const).map((t) => {
          const active = tab === t;
          const count = lists[t].length;
          return (
            <button
              key={t}
              type="button"
              onClick={() => {
                playToggleSound();
                setTab(t);
              }}
              className={`inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-[12px] font-medium transition-colors cursor-pointer ${
                active
                  ? "border-[#4a4a4a] bg-[#363636] text-white"
                  : "border-[#323232] bg-[#252525] text-[#8a8a8a] hover:text-[#d0d0d0]"
              }`}
            >
              <span className="capitalize">{t}</span>
              <span className="text-[#787878] tabular-nums">{count}</span>
            </button>
          );
        })}
      </div>

      {/* Single Unified List (All reminders together — no Today/Upcoming split) */}
      <div className="custom-scrollbar flex-1 overflow-y-auto space-y-2 pr-0.5">
        <DndContext
          sensors={sensors}
          collisionDetection={closestCenter}
          onDragEnd={handleDragEnd}
        >
          <SortableContext
            items={displayedList.map((r) => r.id)}
            strategy={verticalListSortingStrategy}
          >
            <AnimatePresence initial={false}>
              {displayedList.map((r) => (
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
                    draggable={tab === "active"}
                  />
                </motion.div>
              ))}
            </AnimatePresence>
          </SortableContext>
        </DndContext>

        {displayedList.length === 0 && (
          <div className="rounded-xl border border-dashed border-[#343434] py-12 text-center">
            <p className="text-[13px] text-[#727272]">
              {tab === "active"
                ? "No reminders yet — add one above"
                : tab === "completed"
                  ? "No completed reminders"
                  : "Trash is empty"}
            </p>
          </div>
        )}
      </div>

      {/* Create / Edit Modal */}
      <ReminderModal
        open={modalOpen}
        mode={modalMode}
        initialReminder={editingReminder}
        defaultNotifyMinutes={defaultNotifyMinutes}
        onClose={() => setModalOpen(false)}
        onSave={saveReminder}
        onTrash={trashReminder}
      />
    </div>
  );
}
