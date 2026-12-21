"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  DndContext,
  DragEndEvent,
  DragOverEvent,
  DragOverlay,
  DragStartEvent,
  PointerSensor,
  closestCorners,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import { arrayMove } from "@dnd-kit/sortable";
import { AnimatePresence, motion } from "framer-motion";
import {
  Bell,
  CalendarDays,
  CheckCircle2,
  Cloud,
  CloudOff,
  Columns3,
  Plus,
  RefreshCw,
  SlidersHorizontal,
} from "lucide-react";
import { toast } from "sonner";
import type { TaskBucket, TaskItem, TaskPriority } from "@/lib/types";
import {
  formatColumnHeader,
  formatShortDate,
  getColumnIdForTask,
  getOffsetDateKey,
  getTodayKey,
  getUpcomingDateKeys,
  isOverdueDate,
  parseColumnId,
} from "@/lib/dates";
import { KanbanColumn } from "./KanbanColumn";
import { CalendarView } from "./CalendarView";
import { RemindersView } from "./RemindersView";
import { TaskCard } from "./TaskCard";
import { TaskModal } from "./TaskModal";

const STORAGE_KEY = "taskflow_memory_tasks_v1";
const SYNC_INTERVAL_MS = 60_000; // 1 minute background DB sync

function createId() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `task-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

export function TodoWorkspace() {
  const [tasks, setTasks] = useState<TaskItem[]>([]);
  const [hydrated, setHydrated] = useState(false);
  const [view, setView] = useState<"board" | "calendar" | "reminders">("board");
  const [daysAhead, setDaysAhead] = useState(5); // Today + Tomorrow + 3 more days
  const [showCompleted, setShowCompleted] = useState(true);
  const [showWeekly, setShowWeekly] = useState(true);
  const [displayMenuOpen, setDisplayMenuOpen] = useState(false);

  // Composer state (which Kanban column currently shows its inline composer)
  const [openComposerColumn, setOpenComposerColumn] = useState<string | null>(null);

  // Drag state
  const [activeTask, setActiveTask] = useState<TaskItem | null>(null);

  // Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [modalMode, setModalMode] = useState<"create" | "edit">("create");
  const [editingTask, setEditingTask] = useState<TaskItem | null>(null);

  // Sync tracking (in-memory first, DB sync every 60s)
  const dirtyIdsRef = useRef<Set<string>>(new Set());
  const deletedIdsRef = useRef<Set<string>>(new Set());
  const tasksRef = useRef<TaskItem[]>([]);
  const [dirtyCount, setDirtyCount] = useState(0);
  const [syncing, setSyncing] = useState(false);
  const [syncError, setSyncError] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<Date | null>(null);
  const [secondsToSync, setSecondsToSync] = useState(60);

  useEffect(() => {
    tasksRef.current = tasks;
    if (hydrated) {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(tasks));
      } catch {
        // Ignore storage quota errors
      }
    }
  }, [tasks, hydrated]);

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

  // Initial load: instant localStorage cache + background GET /api/tasks
  useEffect(() => {
    try {
      const cached = localStorage.getItem(STORAGE_KEY);
      if (cached) {
        const parsed = JSON.parse(cached) as TaskItem[];
        if (Array.isArray(parsed)) {
          setTasks(parsed);
        }
      }
    } catch {
      // Ignore parse error
    }

    fetch("/api/tasks")
      .then((res) => {
        if (!res.ok) throw new Error("Failed to fetch");
        return res.json();
      })
      .then((data: { tasks: TaskItem[] }) => {
        if (Array.isArray(data.tasks) && dirtyIdsRef.current.size === 0 && deletedIdsRef.current.size === 0) {
          setTasks(data.tasks);
          setLastSyncedAt(new Date());
          setSyncError(false);
        }
      })
      .catch(() => {
        setSyncError(true);
      })
      .finally(() => {
        setHydrated(true);
      });
  }, []);

  // Batched sync to SQLite via Prisma
  const flushSync = useCallback(
    async (options?: { keepalive?: boolean; silent?: boolean }) => {
      const dirtyIds = Array.from(dirtyIdsRef.current);
      const deletedIds = Array.from(deletedIdsRef.current);
      if (dirtyIds.length === 0 && deletedIds.length === 0) {
        setSecondsToSync(60);
        return;
      }

      const taskMap = new Map(tasksRef.current.map((t) => [t.id, t]));
      const upserts = dirtyIds
        .map((id) => taskMap.get(id))
        .filter((t): t is TaskItem => Boolean(t));

      if (!options?.silent) setSyncing(true);
      try {
        const res = await fetch("/api/tasks/sync", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ upserts, deletedIds }),
          keepalive: options?.keepalive ?? false,
        });
        if (!res.ok) throw new Error("Sync failed");

        for (const id of dirtyIds) dirtyIdsRef.current.delete(id);
        for (const id of deletedIds) deletedIdsRef.current.delete(id);
        updateDirtyCount();
        setLastSyncedAt(new Date());
        setSyncError(false);
        setSecondsToSync(60);
      } catch {
        setSyncError(true);
      } finally {
        if (!options?.silent) setSyncing(false);
      }
    },
    [updateDirtyCount]
  );

  // 1-minute periodic sync loop + countdown indicator
  useEffect(() => {
    const syncTimer = setInterval(() => {
      void flushSync();
    }, SYNC_INTERVAL_MS);

    const tickTimer = setInterval(() => {
      setSecondsToSync((prev) => (prev <= 1 ? 60 : prev - 1));
    }, 1000);

    const onVisibilityChange = () => {
      if (document.visibilityState === "hidden") {
        void flushSync({ keepalive: true, silent: true });
      }
    };

    const onBeforeUnload = () => {
      void flushSync({ keepalive: true, silent: true });
    };

    document.addEventListener("visibilitychange", onVisibilityChange);
    window.addEventListener("beforeunload", onBeforeUnload);

    return () => {
      clearInterval(syncTimer);
      clearInterval(tickTimer);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("beforeunload", onBeforeUnload);
    };
  }, [flushSync]);

  // Global keyboard shortcut: 'Q' or 'N' to quick add task for Today
  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTyping =
        target?.tagName === "INPUT" ||
        target?.tagName === "TEXTAREA" ||
        target?.tagName === "SELECT" ||
        target?.isContentEditable;
      if (isTyping || e.metaKey || e.ctrlKey || e.altKey) return;

      if (e.key.toLowerCase() === "q" || e.key.toLowerCase() === "n") {
        e.preventDefault();
        setModalMode("create");
        setEditingTask(null);
        setModalOpen(true);
      }
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, []);

  // Close display popover on outside click
  useEffect(() => {
    if (!displayMenuOpen) return;
    const onClick = (e: MouseEvent) => {
      if (!(e.target as HTMLElement).closest("[data-display-menu]")) {
        setDisplayMenuOpen(false);
      }
    };
    window.addEventListener("mousedown", onClick);
    return () => window.removeEventListener("mousedown", onClick);
  }, [displayMenuOpen]);

  // CRUD actions (100% in-memory instant)
  const addTask = useCallback(
    (data: {
      title: string;
      description: string;
      bucket: TaskBucket;
      dueDate: string | null;
      priority: TaskPriority;
      label: string;
    }) => {
      const now = new Date().toISOString();
      const targetColId = getColumnIdForTask(data.bucket, data.dueDate);
      const maxPos = tasksRef.current
        .filter((t) => getColumnIdForTask(t.bucket, t.dueDate) === targetColId)
        .reduce((max, t) => Math.max(max, t.position), -1);

      const newTask: TaskItem = {
        id: createId(),
        title: data.title.trim(),
        description: data.description.trim(),
        bucket: data.bucket,
        dueDate: data.bucket === "WEEKLY" ? null : data.dueDate ?? getTodayKey(),
        priority: data.priority,
        completed: false,
        completedAt: null,
        position: maxPos + 1,
        label: data.label || "Inbox",
        createdAt: now,
        updatedAt: now,
      };

      setTasks((prev) => [...prev, newTask]);
      markDirty([newTask.id]);
    },
    [markDirty]
  );

  const updateTask = useCallback(
    (data: {
      id?: string;
      title: string;
      description: string;
      bucket: TaskBucket;
      dueDate: string | null;
      priority: TaskPriority;
      label: string;
    }) => {
      if (!data.id) {
        addTask(data);
        return;
      }
      const now = new Date().toISOString();
      setTasks((prev) =>
        prev.map((t) =>
          t.id === data.id
            ? {
                ...t,
                title: data.title.trim(),
                description: data.description.trim(),
                bucket: data.bucket,
                dueDate: data.bucket === "WEEKLY" ? null : data.dueDate,
                priority: data.priority,
                label: data.label || "Inbox",
                updatedAt: now,
              }
            : t
        )
      );
      markDirty([data.id]);
    },
    [addTask, markDirty]
  );

  const toggleComplete = useCallback(
    (id: string) => {
      const target = tasksRef.current.find((t) => t.id === id);
      if (!target) return;

      const nextCompleted = !target.completed;
      const now = new Date().toISOString();

      setTasks((prev) =>
        prev.map((t) =>
          t.id === id
            ? {
                ...t,
                completed: nextCompleted,
                completedAt: nextCompleted ? now : null,
                updatedAt: now,
              }
            : t
        )
      );
      markDirty([id]);

      if (nextCompleted) {
        toast("1 task completed", {
          icon: <CheckCircle2 className="h-4 w-4 text-[#25b84c]" />,
          action: {
            label: "Undo",
            onClick: () => {
              setTasks((prev) =>
                prev.map((t) =>
                  t.id === id
                    ? { ...t, completed: false, completedAt: null, updatedAt: new Date().toISOString() }
                    : t
                )
              );
              markDirty([id]);
            },
          },
        });
      }
    },
    [markDirty]
  );

  const deleteTask = useCallback(
    (id: string) => {
      const snapshot = tasksRef.current.find((t) => t.id === id);
      if (!snapshot) return;

      setTasks((prev) => prev.filter((t) => t.id !== id));
      markDeleted(id);

      toast("Task deleted", {
        action: {
          label: "Undo",
          onClick: () => {
            setTasks((prev) => [...prev, snapshot]);
            markDirty([snapshot.id]);
          },
        },
      });
    },
    [markDeleted, markDirty]
  );

  const rescheduleOverdueToToday = useCallback(() => {
    const todayKey = getTodayKey();
    const changedIds: string[] = [];
    const now = new Date().toISOString();

    setTasks((prev) =>
      prev.map((t) => {
        if (!t.completed && t.bucket === "DATE" && isOverdueDate(t.dueDate)) {
          changedIds.push(t.id);
          return { ...t, dueDate: todayKey, updatedAt: now };
        }
        return t;
      })
    );

    if (changedIds.length > 0) {
      markDirty(changedIds);
      toast(`Rescheduled ${changedIds.length} overdue ${changedIds.length === 1 ? "task" : "tasks"} to Today`);
    }
  }, [markDirty]);

  const moveTaskToDate = useCallback(
    (taskId: string, dateKey: string) => {
      const now = new Date().toISOString();
      setTasks((prev) =>
        prev.map((t) =>
          t.id === taskId
            ? { ...t, bucket: "DATE", dueDate: dateKey, updatedAt: now }
            : t
        )
      );
      markDirty([taskId]);
      toast(`Moved to ${formatShortDate(dateKey)}`);
    },
    [markDirty]
  );

  // Derived columns for Kanban board
  const todayKey = getTodayKey();
  const dateKeys = useMemo(() => getUpcomingDateKeys(daysAhead, 0), [daysAhead]);

  const groupedTasks = useMemo(() => {
    const weeklyActive: TaskItem[] = [];
    const weeklyDone: TaskItem[] = [];
    const overdueActive: TaskItem[] = [];
    const byDateActive = new Map<string, TaskItem[]>();
    const byDateDone = new Map<string, TaskItem[]>();

    for (const key of dateKeys) {
      byDateActive.set(key, []);
      byDateDone.set(key, []);
    }

    const sorted = [...tasks].sort((a, b) => a.position - b.position);

    for (const task of sorted) {
      if (task.bucket === "WEEKLY") {
        if (task.completed) weeklyDone.push(task);
        else weeklyActive.push(task);
        continue;
      }

      if (!task.completed && isOverdueDate(task.dueDate)) {
        overdueActive.push(task);
        continue;
      }

      const key = task.dueDate ?? todayKey;
      if (task.completed) {
        const list = byDateDone.get(key) ?? [];
        list.push(task);
        byDateDone.set(key, list);
      } else {
        const list = byDateActive.get(key) ?? [];
        list.push(task);
        byDateActive.set(key, list);
      }
    }

    return {
      weeklyActive,
      weeklyDone,
      overdueActive,
      byDateActive,
      byDateDone,
    };
  }, [tasks, dateKeys, todayKey]);

  const totalActiveToday = (groupedTasks.byDateActive.get(todayKey) ?? []).length;
  const totalActiveCount = useMemo(
    () => tasks.filter((t) => !t.completed).length,
    [tasks]
  );

  // Drag & Drop handlers for Kanban board
  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: 5 },
    })
  );

  const findColumnOfId = useCallback(
    (id: string): string | null => {
      if (id === "WEEKLY" || id === "OVERDUE" || id.startsWith("DATE:")) return id;
      const task = tasksRef.current.find((t) => t.id === id);
      if (!task) return null;
      if (!task.completed && task.bucket === "DATE" && isOverdueDate(task.dueDate)) {
        return "OVERDUE";
      }
      return getColumnIdForTask(task.bucket, task.dueDate);
    },
    []
  );

  const handleDragStart = (event: DragStartEvent) => {
    const task = tasksRef.current.find((t) => t.id === event.active.id);
    if (task) setActiveTask(task);
  };

  const handleDragOver = (event: DragOverEvent) => {
    const { active, over } = event;
    if (!over) return;

    const activeId = String(active.id);
    const overId = String(over.id);

    const dragged = tasksRef.current.find((t) => t.id === activeId);
    // Keep completed tasks untouched during hover so they don't flicker out of the drawer before drop
    if (!dragged || dragged.completed) return;

    const activeCol = findColumnOfId(activeId);
    const overCol = findColumnOfId(overId);

    if (!activeCol || !overCol || activeCol === overCol || overCol === "OVERDUE") {
      return;
    }

    const { bucket, dueDate } = parseColumnId(overCol);
    const now = new Date().toISOString();

    setTasks((prev) => {
      const next = prev.map((t) =>
        t.id === activeId ? { ...t, bucket, dueDate, updatedAt: now } : t
      );
      return next;
    });
    markDirty([activeId]);
  };

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    setActiveTask(null);
    if (!over) return;

    const activeId = String(active.id);
    const overId = String(over.id);

    const dragged = tasksRef.current.find((t) => t.id === activeId);
    if (!dragged) return;

    const targetCol = findColumnOfId(overId);
    if (!targetCol || targetCol === "OVERDUE") return;

    const overTask = tasksRef.current.find((t) => t.id === overId);
    // If a completed task is dropped back onto another completed task, keep it completed
    if (dragged.completed && overTask?.completed) {
      return;
    }

    const restoringFromCompleted = dragged.completed;
    const { bucket, dueDate } = parseColumnId(targetCol);
    const now = new Date().toISOString();

    setTasks((prev) => {
      // Collect active tasks inside target column in order (include the dragged task if restoring)
      const colTasks = prev
        .filter(
          (t) =>
            (t.id === activeId || !t.completed) &&
            getColumnIdForTask(
              t.id === activeId ? bucket : t.bucket,
              t.id === activeId ? dueDate : t.dueDate
            ) === targetCol
        )
        .sort((a, b) => a.position - b.position);

      const oldIndex = colTasks.findIndex((t) => t.id === activeId);
      const newIndex = colTasks.findIndex((t) => t.id === overId);

      let reordered = colTasks;
      if (oldIndex !== -1 && newIndex !== -1 && oldIndex !== newIndex) {
        reordered = arrayMove(colTasks, oldIndex, newIndex);
      }

      const posMap = new Map<string, number>();
      reordered.forEach((t, idx) => posMap.set(t.id, idx));

      markDirty(reordered.map((t) => t.id));

      return prev.map((t) => {
        if (posMap.has(t.id)) {
          return {
            ...t,
            bucket: t.id === activeId ? bucket : t.bucket,
            dueDate: t.id === activeId ? dueDate : t.dueDate,
            completed: t.id === activeId ? false : t.completed,
            completedAt: t.id === activeId ? null : t.completedAt,
            position: posMap.get(t.id)!,
            updatedAt: now,
          };
        }
        return t;
      });
    });

    if (restoringFromCompleted) {
      const colLabel =
        targetCol === "WEEKLY"
          ? "Weekly"
          : dueDate
            ? formatShortDate(dueDate)
            : "active list";
      toast(`Task restored to ${colLabel}`);
    }
  };

  const openEditModal = useCallback((task: TaskItem) => {
    setEditingTask(task);
    setModalMode("edit");
    setModalOpen(true);
  }, []);

  const openQuickAdd = useCallback(() => {
    setEditingTask(null);
    setModalMode("create");
    setModalOpen(true);
  }, []);

  return (
    <div className="flex h-screen w-full flex-col overflow-hidden bg-[#1e1e1e] text-[#ececec]">
      {/* Minimal Top Header — NO sidebar */}
      <header className="flex h-14 shrink-0 items-center justify-between gap-4 border-b border-[#2c2c2c] px-5 bg-[#1e1e1e]/95 backdrop-blur-sm z-20">
        {/* Left: Brand & Today summary */}
        <div className="flex items-center gap-3 min-w-0">
          <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#dc4c3e] text-white shadow-[0_2px_10px_rgba(220,76,62,0.35)]">
            <CheckCircle2 className="h-4 w-4 stroke-[2.5]" />
          </div>
          <div className="flex items-baseline gap-2.5 min-w-0">
            <h1 className="text-[17px] font-bold tracking-[-0.02em] text-white truncate">
              Today
            </h1>
            <span className="hidden sm:inline text-[12px] text-[#848484] tabular-nums">
              {totalActiveToday} today · {totalActiveCount} total
            </span>
          </div>
        </div>

        {/* Center: Smooth Board / Calendar / Reminders Segmented Toggle */}
        <div className="relative flex items-center rounded-lg border border-[#323232] bg-[#252525] p-0.5">
          {(["board", "calendar", "reminders"] as const).map((tab) => {
            const active = view === tab;
            return (
              <button
                key={tab}
                type="button"
                onClick={() => setView(tab)}
                className={`relative z-10 flex items-center gap-1.5 rounded-md px-3 py-1 text-[12.5px] font-medium transition-colors cursor-pointer ${
                  active ? "text-white" : "text-[#8e8e8e] hover:text-[#d0d0d0]"
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="activeViewPill"
                    transition={{ type: "spring", stiffness: 420, damping: 32 }}
                    className="absolute inset-0 -z-10 rounded-md bg-[#363636] shadow-sm"
                  />
                )}
                {tab === "board" ? (
                  <Columns3 className="h-3.5 w-3.5" />
                ) : tab === "calendar" ? (
                  <CalendarDays className="h-3.5 w-3.5" />
                ) : (
                  <Bell className="h-3.5 w-3.5" />
                )}
                <span className="capitalize">{tab}</span>
              </button>
            );
          })}
        </div>

        {/* Right: Sync status, Display options, Quick Add */}
        <div className="flex items-center gap-2 shrink-0">
          {/* In-memory sync pill */}
          <button
            type="button"
            onClick={() => void flushSync()}
            title={
              dirtyCount > 0
                ? `${dirtyCount} pending changes · Auto-syncs every 60s. Click to sync now.`
                : lastSyncedAt
                  ? `Synced with SQLite at ${lastSyncedAt.toLocaleTimeString()}`
                  : "In-memory ready"
            }
            className={`hidden md:inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-[12px] font-medium transition-colors cursor-pointer ${
              syncError
                ? "border-[#dc4c3e]/40 bg-[#dc4c3e]/10 text-[#ff7066]"
                : dirtyCount > 0
                  ? "border-[#eb8909]/35 bg-[#eb8909]/10 text-[#ffaa33]"
                  : "border-[#303030] bg-[#242424] text-[#848484] hover:text-[#cfcfcf]"
            }`}
          >
            {syncing ? (
              <RefreshCw className="h-3 w-3 animate-spin" />
            ) : syncError ? (
              <CloudOff className="h-3 w-3" />
            ) : (
              <Cloud className="h-3 w-3" />
            )}
            <span className="tabular-nums">
              {syncing
                ? "Syncing…"
                : syncError
                  ? "Retry sync"
                  : dirtyCount > 0
                    ? `${dirtyCount} unsaved · ${secondsToSync}s`
                    : "Synced"}
            </span>
          </button>

          {/* Display popover */}
          <div className="relative" data-display-menu>
            <button
              type="button"
              onClick={() => setDisplayMenuOpen((o) => !o)}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#323232] bg-[#252525] px-2.5 text-[12.5px] font-medium text-[#cfcfcf] hover:bg-[#303030] hover:text-white transition-colors cursor-pointer"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Display</span>
            </button>

            <AnimatePresence>
              {displayMenuOpen && (
                <motion.div
                  initial={{ opacity: 0, y: 4, scale: 0.97 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 4, scale: 0.97 }}
                  transition={{ duration: 0.12 }}
                  className="absolute right-0 top-10 z-40 w-56 rounded-xl border border-[#3a3a3a] bg-[#262626] p-3 shadow-[0_14px_36px_rgba(0,0,0,0.55)] space-y-3"
                >
                  <label className="flex items-center justify-between text-[12.5px] text-[#e0e0e0] cursor-pointer">
                    <span>Show completed</span>
                    <input
                      type="checkbox"
                      checked={showCompleted}
                      onChange={(e) => setShowCompleted(e.target.checked)}
                      className="accent-[#dc4c3e] h-4 w-4 cursor-pointer"
                    />
                  </label>
                  <label className="flex items-center justify-between text-[12.5px] text-[#e0e0e0] cursor-pointer">
                    <span>Show weekly column</span>
                    <input
                      type="checkbox"
                      checked={showWeekly}
                      onChange={(e) => setShowWeekly(e.target.checked)}
                      className="accent-[#dc4c3e] h-4 w-4 cursor-pointer"
                    />
                  </label>
                  <div className="border-t border-[#343434] pt-2.5">
                    <p className="mb-1.5 text-[11px] font-medium text-[#8a8a8a]">
                      Days visible
                    </p>
                    <div className="flex items-center gap-1">
                      {[5, 7, 10].map((n) => (
                        <button
                          key={n}
                          type="button"
                          onClick={() => setDaysAhead(n)}
                          className={`flex-1 rounded-md py-1 text-[11.5px] font-medium transition-colors cursor-pointer ${
                            daysAhead === n
                              ? "bg-[#dc4c3e] text-white"
                              : "bg-[#323232] text-[#b4b4b4] hover:bg-[#3c3c3c]"
                          }`}
                        >
                          {n}d
                        </button>
                      ))}
                    </div>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {/* Primary + Add task button */}
          <motion.button
            type="button"
            whileTap={{ scale: 0.95 }}
            onClick={openQuickAdd}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#dc4c3e] px-3 text-[12.5px] font-semibold text-white hover:bg-[#e5594c] shadow-[0_2px_10px_rgba(220,76,62,0.3)] transition-colors cursor-pointer"
          >
            <Plus className="h-4 w-4 stroke-[2.5]" />
            <span className="hidden sm:inline">Add task</span>
          </motion.button>
        </div>
      </header>

      {/* Main Canvas */}
      <main className="relative flex-1 min-h-0 pt-4">
        <AnimatePresence mode="wait">
          {view === "board" ? (
            <motion.div
              key="board"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.16, ease: "easeOut" }}
              className="h-full min-h-0"
            >
              <DndContext
                sensors={sensors}
                collisionDetection={closestCorners}
                onDragStart={handleDragStart}
                onDragOver={handleDragOver}
                onDragEnd={handleDragEnd}
              >
                <div className="custom-scrollbar flex h-full items-stretch gap-3 overflow-x-auto px-5 pb-5">
                  {/* 1. Far Left: Weekly Tasks Column */}
                  {showWeekly && (
                    <KanbanColumn
                      id="WEEKLY"
                      title="Weekly"
                      subtitle="Flexible goals"
                      tasks={groupedTasks.weeklyActive}
                      completedTasks={groupedTasks.weeklyDone}
                      variant="weekly"
                      targetLabel="Weekly"
                      showCompleted={showCompleted}
                      isComposerOpen={openComposerColumn === "WEEKLY"}
                      onOpenComposer={() => setOpenComposerColumn("WEEKLY")}
                      onCloseComposer={() => setOpenComposerColumn(null)}
                      onAddTask={(data) =>
                        addTask({ ...data, bucket: "WEEKLY", dueDate: null })
                      }
                      onToggleComplete={toggleComplete}
                      onEditTask={openEditModal}
                      onDeleteTask={deleteTask}
                    />
                  )}

                  {/* Optional Overdue Column (like Todoist screenshot) */}
                  {groupedTasks.overdueActive.length > 0 && (
                    <KanbanColumn
                      id="OVERDUE"
                      title="Overdue"
                      tasks={groupedTasks.overdueActive}
                      variant="overdue"
                      targetLabel="Overdue"
                      showCompleted={false}
                      isComposerOpen={false}
                      onOpenComposer={() => {}}
                      onCloseComposer={() => {}}
                      onAddTask={() => {}}
                      onToggleComplete={toggleComplete}
                      onEditTask={openEditModal}
                      onDeleteTask={deleteTask}
                      onRescheduleAll={rescheduleOverdueToToday}
                    />
                  )}

                  {/* 2. Today, Tomorrow, and Upcoming Date Columns */}
                  {dateKeys.map((dateKey, idx) => {
                    const header = formatColumnHeader(dateKey);
                    const colId = `DATE:${dateKey}`;
                    const variant =
                      idx === 0 ? "today" : idx === 1 ? "tomorrow" : "date";
                    return (
                      <KanbanColumn
                        key={colId}
                        id={colId}
                        title={header.title}
                        tasks={groupedTasks.byDateActive.get(dateKey) ?? []}
                        completedTasks={groupedTasks.byDateDone.get(dateKey) ?? []}
                        variant={variant}
                        targetLabel={
                          header.isToday
                            ? "Today"
                            : header.isTomorrow
                              ? "Tomorrow"
                              : header.title.split(" · ")[0]
                        }
                        showCompleted={showCompleted}
                        isComposerOpen={openComposerColumn === colId}
                        onOpenComposer={() => setOpenComposerColumn(colId)}
                        onCloseComposer={() => setOpenComposerColumn(null)}
                        onAddTask={(data) =>
                          addTask({ ...data, bucket: "DATE", dueDate: dateKey })
                        }
                        onToggleComplete={toggleComplete}
                        onEditTask={openEditModal}
                        onDeleteTask={deleteTask}
                      />
                    );
                  })}

                  {/* Add another day column button */}
                  <button
                    type="button"
                    onClick={() => setDaysAhead((d) => d + 2)}
                    className="flex h-12 w-[220px] shrink-0 items-center justify-center gap-2 rounded-xl border border-dashed border-[#343434] text-[13px] font-medium text-[#7e7e7e] hover:border-[#4e4e4e] hover:bg-[#242424] hover:text-[#ececec] transition-colors cursor-pointer"
                  >
                    <Plus className="h-4 w-4" />
                    <span>Add {formatShortDate(getOffsetDateKey(daysAhead))}</span>
                  </button>
                </div>

                {/* Floating Drag Ghost */}
                <DragOverlay dropAnimation={null}>
                  {activeTask ? (
                    <div className="w-[280px]">
                      <TaskCard
                        task={activeTask}
                        isOverlay
                        onToggleComplete={() => {}}
                        onEdit={() => {}}
                        onDelete={() => {}}
                      />
                    </div>
                  ) : null}
                </DragOverlay>
              </DndContext>
            </motion.div>
          ) : view === "calendar" ? (
            <motion.div
              key="calendar"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.16, ease: "easeOut" }}
              className="h-full min-h-0"
            >
              <CalendarView
                tasks={tasks}
                showCompleted={showCompleted}
                onAddTask={addTask}
                onMoveTaskToDate={moveTaskToDate}
                onToggleComplete={toggleComplete}
                onEditTask={openEditModal}
                onDeleteTask={deleteTask}
              />
            </motion.div>
          ) : (
            <motion.div
              key="reminders"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.16, ease: "easeOut" }}
              className="h-full min-h-0"
            >
              <RemindersView />
            </motion.div>
          )}
        </AnimatePresence>

        {/* Subtle Floating '+' FAB in canvas for instant Today task creation */}
        <motion.button
          type="button"
          whileHover={{ scale: 1.06 }}
          whileTap={{ scale: 0.94 }}
          onClick={openQuickAdd}
          title="Quick add task for Today (Q)"
          className="fixed bottom-6 right-6 z-30 flex h-12 w-12 items-center justify-center rounded-full bg-[#dc4c3e] text-white shadow-[0_8px_24px_rgba(220,76,62,0.45)] hover:bg-[#e5594c] transition-colors cursor-pointer"
        >
          <Plus className="h-5 w-5 stroke-[2.5]" />
        </motion.button>
      </main>

      {/* Quick Add / Edit Modal */}
      <TaskModal
        open={modalOpen}
        mode={modalMode}
        initialTask={editingTask}
        defaultBucket="DATE"
        defaultDueDate={todayKey}
        onClose={() => setModalOpen(false)}
        onSave={updateTask}
        onDelete={deleteTask}
      />
    </div>
  );
}
