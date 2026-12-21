"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  DndContext,
  DragEndEvent,
  DragOverEvent,
  DragOverlay,
  DragStartEvent,
  MouseSensor,
  TouchSensor,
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
  RotateCcw,
  Settings,
  Volume2,
  VolumeX,
  X,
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
import {
  isSoundsEnabled,
  playAddSound,
  playCompleteSound,
  playDeleteSound,
  playDropSound,
  playRestoreSound,
  playToggleSound,
  setSoundsEnabled,
} from "@/lib/sounds";
import { formatMinutes, timeInputToMinutes } from "@/lib/reminders";
import { apiUrl } from "@/lib/api";
import { syncLocalNotifications } from "@/lib/notifications";
import { KanbanColumn } from "./KanbanColumn";
import { CalendarView } from "./CalendarView";
import { RemindersView } from "./RemindersView";
import { MobileTodoView } from "./MobileTodoView";
import { TaskCard } from "./TaskCard";
import { TaskModal } from "./TaskModal";

const STORAGE_KEY = "taskflow_memory_tasks_v1";
const DEFAULT_TIMES_KEY = "taskflow_default_notify_minutes_v1";
const SYNC_DEBOUNCE_MS = 600; // Event-driven debounced DB sync (zero polling!)

function createId() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `task-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

export function TodoWorkspace() {
  const [tasks, setTasks] = useState<TaskItem[]>([]);
  const [hydrated, setHydrated] = useState(false);
  const [view, setView] = useState<"board" | "calendar" | "completed" | "reminders" | "settings">("board");
  const [daysAhead, setDaysAhead] = useState(5); // Today + Tomorrow + 3 more days
  const [showCompleted, setShowCompleted] = useState(true);
  const [showWeekly, setShowWeekly] = useState(true);
  const [settingsMenuOpen, setSettingsMenuOpen] = useState(false);
  const [addMenuOpen, setAddMenuOpen] = useState(false);
  const [soundsOn, setSoundsOn] = useState(true);
  const [defaultNotifyMinutes, setDefaultNotifyMinutes] = useState<number[]>([540, 1080]);
  const [newDefaultTime, setNewDefaultTime] = useState("09:00");
  const [reminderCreateSignal, setReminderCreateSignal] = useState(0);

  // Composer state (which Kanban column currently shows its inline composer)
  const [openComposerColumn, setOpenComposerColumn] = useState<string | null>(null);

  // Drag state
  const [activeTask, setActiveTask] = useState<TaskItem | null>(null);

  // Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [modalMode, setModalMode] = useState<"create" | "edit">("create");
  const [modalDefaultBucket, setModalDefaultBucket] = useState<TaskBucket>("DATE");
  const [modalDefaultDueDate, setModalDefaultDueDate] = useState<string | null>(null);
  const [editingTask, setEditingTask] = useState<TaskItem | null>(null);

  // Sync tracking (in-memory first, DB sync every 60s)
  const dirtyIdsRef = useRef<Set<string>>(new Set());
  const deletedIdsRef = useRef<Set<string>>(new Set());
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const retryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const tasksRef = useRef<TaskItem[]>([]);
  const [dirtyCount, setDirtyCount] = useState(0);
  const [syncing, setSyncing] = useState(false);
  const [syncError, setSyncError] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<Date | null>(null);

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

    fetch(apiUrl("/api/tasks"))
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

  // Batched event-driven sync to Render PostgreSQL
  const flushSync = useCallback(
    async (options?: { keepalive?: boolean; silent?: boolean }) => {
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }
      if (retryTimerRef.current) {
        clearTimeout(retryTimerRef.current);
        retryTimerRef.current = null;
      }

      const dirtyIds = Array.from(dirtyIdsRef.current);
      const deletedIds = Array.from(deletedIdsRef.current);
      if (dirtyIds.length === 0 && deletedIds.length === 0) {
        return;
      }

      const taskMap = new Map(tasksRef.current.map((t) => [t.id, t]));
      const upserts = dirtyIds
        .map((id) => taskMap.get(id))
        .filter((t): t is TaskItem => Boolean(t));

      if (!options?.silent) setSyncing(true);
      try {
        const res = await fetch(apiUrl("/api/tasks/sync"), {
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
      } catch {
        setSyncError(true);
        // Retry once after backoff if still online
        if (!options?.keepalive && typeof navigator !== "undefined" && navigator.onLine) {
          retryTimerRef.current = setTimeout(() => {
            void flushSync({ silent: true });
          }, 8000);
        }
      } finally {
        if (!options?.silent) setSyncing(false);
      }
    },
    [updateDirtyCount]
  );

  // Schedule debounced sync 600ms after any local change (zero idle DB calls!)
  useEffect(() => {
    if (dirtyCount === 0) return;
    if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
    debounceTimerRef.current = setTimeout(() => {
      void flushSync();
    }, SYNC_DEBOUNCE_MS);
    return () => {
      if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
    };
  }, [dirtyCount, tasks, flushSync]);

  // Flush pending changes immediately on app hide, unload, or network reconnect
  useEffect(() => {
    const onVisibilityChange = () => {
      if (document.visibilityState === "hidden") {
        void flushSync({ keepalive: true, silent: true });
      }
    };

    const onBeforeUnload = () => {
      void flushSync({ keepalive: true, silent: true });
    };

    const onOnline = () => {
      void flushSync({ silent: true });
    };

    document.addEventListener("visibilitychange", onVisibilityChange);
    window.addEventListener("beforeunload", onBeforeUnload);
    window.addEventListener("online", onOnline);

    return () => {
      if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
      if (retryTimerRef.current) clearTimeout(retryTimerRef.current);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("beforeunload", onBeforeUnload);
      window.removeEventListener("online", onOnline);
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

  // Close settings / add popovers on outside click
  useEffect(() => {
    setSoundsOn(isSoundsEnabled());
    try {
      const savedTimes = localStorage.getItem(DEFAULT_TIMES_KEY);
      if (savedTimes) {
        const parsed = JSON.parse(savedTimes);
        if (Array.isArray(parsed)) {
          setDefaultNotifyMinutes(
            parsed.filter((n): n is number => typeof n === "number" && Number.isFinite(n))
          );
        }
      }
    } catch {
      // ignore
    }
  }, []);

  const updateDefaultNotifyMinutes = useCallback((next: number[]) => {
    const sorted = Array.from(new Set(next)).sort((a, b) => a - b);
    setDefaultNotifyMinutes(sorted);
    try {
      localStorage.setItem(DEFAULT_TIMES_KEY, JSON.stringify(sorted));
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    if (!settingsMenuOpen && !addMenuOpen) return;
    const onClick = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      if (settingsMenuOpen && !target.closest("[data-settings-menu]")) {
        setSettingsMenuOpen(false);
      }
      if (addMenuOpen && !target.closest("[data-add-menu]")) {
        setAddMenuOpen(false);
      }
    };
    window.addEventListener("mousedown", onClick);
    return () => window.removeEventListener("mousedown", onClick);
  }, [settingsMenuOpen, addMenuOpen]);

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
      playAddSound();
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
        playCompleteSound();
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
              playRestoreSound();
            },
          },
        });
      } else {
        playRestoreSound();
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
      playDeleteSound();

      toast("Task deleted", {
        action: {
          label: "Undo",
          onClick: () => {
            setTasks((prev) => [...prev, snapshot]);
            markDirty([snapshot.id]);
            playRestoreSound();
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

  const moveTask = useCallback(
    (id: string, bucket: TaskBucket, dueDate: string | null) => {
      const now = new Date().toISOString();
      setTasks((prev) =>
        prev.map((t) =>
          t.id === id
            ? {
                ...t,
                bucket,
                dueDate: bucket === "WEEKLY" ? null : dueDate ?? getTodayKey(),
                completed: false,
                completedAt: null,
                updatedAt: now,
              }
            : t
        )
      );
      markDirty([id]);
      playDropSound();
      toast(
        bucket === "WEEKLY"
          ? "Moved to Weekly"
          : `Moved to ${formatShortDate(dueDate ?? getTodayKey())}`
      );
    },
    [markDirty]
  );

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
      playDropSound();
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

  const completedTasksList = useMemo(
    () =>
      tasks
        .filter((t) => t.completed)
        .sort((a, b) => {
          const at = a.completedAt ? new Date(a.completedAt).getTime() : 0;
          const bt = b.completedAt ? new Date(b.completedAt).getTime() : 0;
          return bt - at;
        }),
    [tasks]
  );

  // Drag & Drop handlers for Kanban board
  const sensors = useSensors(
    useSensor(MouseSensor, {
      activationConstraint: { distance: 5 },
    }),
    useSensor(TouchSensor, {
      activationConstraint: { delay: 180, tolerance: 8 },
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
      playRestoreSound();
      const colLabel =
        targetCol === "WEEKLY"
          ? "Weekly"
          : dueDate
            ? formatShortDate(dueDate)
            : "active list";
      toast(`Task restored to ${colLabel}`);
    } else {
      playDropSound();
    }
  };

  const openEditModal = useCallback((task: TaskItem) => {
    setEditingTask(task);
    setModalMode("edit");
    setModalOpen(true);
  }, []);

  const openQuickAdd = useCallback(() => {
    setEditingTask(null);
    setModalDefaultBucket("DATE");
    setModalDefaultDueDate(getTodayKey());
    setModalMode("create");
    setModalOpen(true);
  }, []);

  const openCreateTaskFor = useCallback((bucket: TaskBucket, dueDate: string | null) => {
    setEditingTask(null);
    setModalDefaultBucket(bucket);
    setModalDefaultDueDate(dueDate);
    setModalMode("create");
    setModalOpen(true);
  }, []);

  // Schedule native local notifications whenever tasks or default times change
  useEffect(() => {
    if (!hydrated) return;
    let cancelled = false;
    const run = async () => {
      try {
        const raw = localStorage.getItem("taskflow_reminders_v1");
        const rems = raw ? JSON.parse(raw) : [];
        if (!cancelled) {
          await syncLocalNotifications(tasks, Array.isArray(rems) ? rems : [], defaultNotifyMinutes);
        }
      } catch {
        // ignore
      }
    };
    const timer = setTimeout(() => void run(), 1500);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [tasks, defaultNotifyMinutes, hydrated]);

  return (
    <div className="flex h-screen w-full flex-col overflow-hidden bg-[#1e1e1e] text-[#ececec]">
      {/* Minimal Top Header — NO sidebar */}
      <header className="flex h-14 shrink-0 items-center justify-between gap-4 border-b border-[#2c2c2c] px-5 bg-[#1e1e1e]/95 backdrop-blur-sm z-20">
        {/* Left: Brand mark + Board / Calendar / Reminders Toggle */}
        <div className="flex items-center gap-3 min-w-0">
          <img
            src="/logo.svg"
            alt="To Do Reminder"
            className="h-8 w-8 shrink-0 rounded-lg shadow-[0_2px_10px_rgba(220,76,62,0.35)]"
          />

          <div className="relative hidden md:flex items-center rounded-lg border border-[#323232] bg-[#252525] p-0.5">
            {(["board", "calendar", "reminders"] as const).map((tab) => {
              const active = view === tab;
              return (
                <button
                  key={tab}
                  type="button"
                  onClick={() => {
                    if (view !== tab) playToggleSound();
                    setView(tab);
                  }}
                  className={`relative z-10 flex h-7 items-center gap-1.5 rounded-md px-3 text-[12.5px] font-medium transition-colors cursor-pointer ${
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
        </div>

        {/* Right: Sync pill, '+' icon menu (Task / Reminder), Settings icon */}
        <div className="flex items-center gap-2 shrink-0">
          {/* In-memory sync pill */}
          <button
            type="button"
            onClick={() => void flushSync()}
            title={
              dirtyCount > 0
                ? `${dirtyCount} pending changes · Auto-syncs after edits. Click to sync now.`
                : lastSyncedAt
                  ? `Synced at ${lastSyncedAt.toLocaleTimeString()}`
                  : "In-memory ready"
            }
            className={`inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-[12px] font-medium transition-colors cursor-pointer ${
              syncError
                ? "border-[#dc4c3e]/40 bg-[#dc4c3e]/10 text-[#ff7066]"
                : dirtyCount > 0
                  ? "border-[#eb8909]/35 bg-[#eb8909]/10 text-[#ffaa33]"
                  : "border-[#303030] bg-[#242424] text-[#848484] hover:text-[#cfcfcf]"
            }`}
          >
            {syncing ? (
              <RefreshCw className="h-3.5 w-3.5 animate-spin" />
            ) : syncError ? (
              <CloudOff className="h-3.5 w-3.5" />
            ) : (
              <Cloud className="h-3.5 w-3.5" />
            )}
            <span className="tabular-nums hidden sm:inline">
              {syncing
                ? "Syncing…"
                : syncError
                  ? "Retry sync"
                  : dirtyCount > 0
                    ? `Saving ${dirtyCount}…`
                    : "Synced"}
            </span>
            <span className="tabular-nums sm:hidden">
              {syncing ? "…" : dirtyCount > 0 ? dirtyCount : "Sync"}
            </span>
          </button>

          {/* Icon-only '+' button: Create Task or Reminder */}
          <div className="relative" data-add-menu>
            <motion.button
              type="button"
              whileTap={{ scale: 0.92 }}
              onClick={() => {
                playToggleSound();
                setAddMenuOpen((o) => !o);
                setSettingsMenuOpen(false);
              }}
              aria-label="Create task or reminder"
              title="Create task or reminder"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-[#dc4c3e] text-white hover:bg-[#e5594c] shadow-[0_2px_10px_rgba(220,76,62,0.3)] transition-colors cursor-pointer"
            >
              <Plus className="h-4 w-4 stroke-[2.5]" />
            </motion.button>

            <AnimatePresence>
              {addMenuOpen && (
                <motion.div
                  initial={{ opacity: 0, y: 4, scale: 0.96 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 4, scale: 0.96 }}
                  transition={{ duration: 0.12 }}
                  className="absolute right-0 top-10 z-40 w-44 rounded-xl border border-[#3a3a3a] bg-[#262626] p-1.5 shadow-[0_14px_36px_rgba(0,0,0,0.55)]"
                >
                  <button
                    type="button"
                    onClick={() => {
                      setAddMenuOpen(false);
                      playToggleSound();
                      openQuickAdd();
                    }}
                    className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13px] font-medium text-[#e8e8e8] hover:bg-[#343434] transition-colors cursor-pointer"
                  >
                    <CheckCircle2 className="h-4 w-4 text-[#dc4c3e]" />
                    <span>New task</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setAddMenuOpen(false);
                      playToggleSound();
                      setView("reminders");
                      setReminderCreateSignal((s) => s + 1);
                    }}
                    className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13px] font-medium text-[#e8e8e8] hover:bg-[#343434] transition-colors cursor-pointer"
                  >
                    <Bell className="h-4 w-4 text-[#dc4c3e]" />
                    <span>New reminder</span>
                  </button>
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {/* Settings icon on the very right */}
          <div className="relative" data-settings-menu>
            <button
              type="button"
              onClick={() => {
                playToggleSound();
                setSettingsMenuOpen((o) => !o);
                setAddMenuOpen(false);
              }}
              aria-label="Settings"
              title="Settings"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#323232] bg-[#252525] text-[#bdbdbd] hover:bg-[#303030] hover:text-white transition-colors cursor-pointer"
            >
              <Settings className="h-4 w-4" />
            </button>

            <AnimatePresence>
              {settingsMenuOpen && (
                <motion.div
                  initial={{ opacity: 0, y: 4, scale: 0.97 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 4, scale: 0.97 }}
                  transition={{ duration: 0.12 }}
                  className="absolute right-0 top-10 z-40 w-68 rounded-xl border border-[#3a3a3a] bg-[#262626] p-3 shadow-[0_14px_36px_rgba(0,0,0,0.55)] space-y-3"
                >
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-[#7e7e7e]">
                    Settings
                  </p>
                  <label className="flex items-center justify-between text-[12.5px] text-[#e0e0e0] cursor-pointer">
                    <span className="inline-flex items-center gap-1.5">
                      {soundsOn ? (
                        <Volume2 className="h-3.5 w-3.5 text-[#25b84c]" />
                      ) : (
                        <VolumeX className="h-3.5 w-3.5 text-[#8a8a8a]" />
                      )}
                      UI sounds
                    </span>
                    <input
                      type="checkbox"
                      checked={soundsOn}
                      onChange={(e) => {
                        const next = e.target.checked;
                        setSoundsOn(next);
                        setSoundsEnabled(next);
                        if (next) playToggleSound();
                      }}
                      className="accent-[#dc4c3e] h-4 w-4 cursor-pointer"
                    />
                  </label>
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
                          onClick={() => {
                            playToggleSound();
                            setDaysAhead(n);
                          }}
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
                  <div className="border-t border-[#343434] pt-2.5 space-y-2">
                    <p className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#8a8a8a]">
                      <Bell className="h-3 w-3 text-[#dc4c3e]" />
                      Default reminder times
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {defaultNotifyMinutes.map((m) => (
                        <span
                          key={m}
                          className="inline-flex items-center gap-1 rounded-md border border-[#424242] bg-[#323232] px-2 py-0.5 text-[11px] font-medium text-[#e0e0e0]"
                        >
                          {formatMinutes(m)}
                          <button
                            type="button"
                            onClick={() => {
                              playToggleSound();
                              updateDefaultNotifyMinutes(
                                defaultNotifyMinutes.filter((t) => t !== m)
                              );
                            }}
                            aria-label={`Remove ${formatMinutes(m)}`}
                            className="text-[#8a8a8a] hover:text-white cursor-pointer"
                          >
                            <X className="h-2.5 w-2.5" />
                          </button>
                        </span>
                      ))}
                    </div>
                    <div className="flex items-center gap-1.5">
                      <input
                        type="time"
                        value={newDefaultTime}
                        onChange={(e) => setNewDefaultTime(e.target.value)}
                        className="h-7 flex-1 rounded-md border border-[#3c3c3c] bg-[#202020] px-2 text-[11.5px] text-[#e6e6e6] outline-none [color-scheme:dark] cursor-pointer"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          const mins = timeInputToMinutes(newDefaultTime);
                          if (mins === null) return;
                          playAddSound();
                          updateDefaultNotifyMinutes([...defaultNotifyMinutes, mins]);
                        }}
                        className="inline-flex h-7 items-center gap-1 rounded-md bg-[#dc4c3e] px-2.5 text-[11.5px] font-medium text-white hover:bg-[#e5594c] cursor-pointer"
                      >
                        <Plus className="h-3 w-3" />
                        Add
                      </button>
                    </div>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>
      </header>

      {/* Main Canvas (extra bottom padding on mobile for bottom nav bar) */}
      <main className="relative flex-1 min-h-0 pt-3 md:pt-4 pb-[calc(64px+env(safe-area-inset-bottom))] md:pb-0">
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
              {/* Mobile Phone Layout: Fixed Weekly (top) + Swipeable Days (bottom) */}
              <div className="h-full min-h-0 md:hidden">
                <MobileTodoView
                  tasks={tasks}
                  showCompleted={showCompleted}
                  onAddTask={addTask}
                  onOpenCreateTask={openCreateTaskFor}
                  onMoveTask={moveTask}
                  onMoveTaskToDate={moveTaskToDate}
                  onToggleComplete={toggleComplete}
                  onEditTask={openEditModal}
                  onDeleteTask={deleteTask}
                  onRescheduleOverdue={rescheduleOverdueToToday}
                />
              </div>

              {/* Desktop Horizontal Kanban Board */}
              <div className="hidden md:block h-full min-h-0">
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
                        onMoveTask={moveTask}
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
                        onMoveTask={moveTask}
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
                          onMoveTask={moveTask}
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
              </div>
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
          ) : view === "completed" ? (
            <motion.div
              key="completed"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.16, ease: "easeOut" }}
              className="custom-scrollbar h-full overflow-y-auto px-3.5 pb-6 space-y-2.5"
            >
              <div className="mb-2 flex items-center gap-2">
                <CheckCircle2 className="h-5 w-5 text-[#25b84c]" />
                <h2 className="text-[18px] font-bold tracking-[-0.01em] text-white">
                  Completed
                </h2>
                <span className="rounded-md bg-[#2a2a2a] px-2 py-0.5 text-[11.5px] font-medium text-[#929292] tabular-nums">
                  {completedTasksList.length}
                </span>
              </div>

              {completedTasksList.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-[#343434] py-12 text-center">
                  <p className="text-[13px] text-[#787878]">No completed tasks yet</p>
                </div>
              ) : (
                completedTasksList.map((task) => (
                  <div
                    key={task.id}
                    className="flex items-start gap-2.5 rounded-xl border border-[#323232] bg-[#252525] px-3 py-2.5"
                  >
                    <button
                      type="button"
                      aria-label="Revert to active"
                      onClick={() => toggleComplete(task.id)}
                      className="mt-0.5 flex h-[19px] w-[19px] shrink-0 items-center justify-center rounded-full bg-[#25b84c] text-white"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                    </button>

                    <div
                      className="min-w-0 flex-1"
                      onClick={() => openEditModal(task)}
                    >
                      <p className="text-[13.5px] leading-snug text-[#9a9a9a] line-through break-words">
                        {task.title}
                      </p>
                      <p className="mt-1 text-[11px] text-[#707070]">
                        {task.bucket === "WEEKLY"
                          ? "Weekly"
                          : task.dueDate
                            ? formatShortDate(task.dueDate)
                            : "Today"}
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => toggleComplete(task.id)}
                      className="inline-flex h-7 shrink-0 items-center gap-1 rounded-lg border border-[#3a3a3a] bg-[#2f2f2f] px-2 text-[11.5px] font-medium text-[#e0e0e0] active:bg-[#3a3a3a]"
                    >
                      <RotateCcw className="h-3 w-3" />
                      <span>Revert</span>
                    </button>
                  </div>
                ))
              )}
            </motion.div>
          ) : view === "reminders" ? (
            <motion.div
              key="reminders"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.16, ease: "easeOut" }}
              className="h-full min-h-0"
            >
              <RemindersView
                openCreateSignal={reminderCreateSignal}
                defaultNotifyMinutes={defaultNotifyMinutes}
              />
            </motion.div>
          ) : (
            <motion.div
              key="settings"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.16, ease: "easeOut" }}
              className="custom-scrollbar h-full overflow-y-auto px-4 pb-6 space-y-4"
            >
              <h2 className="text-[19px] font-bold text-white">Settings</h2>

              <div className="rounded-xl border border-[#343434] bg-[#252525] p-4 space-y-4">
                <label className="flex items-center justify-between text-[14px] text-[#ececec]">
                  <span className="inline-flex items-center gap-2">
                    {soundsOn ? (
                      <Volume2 className="h-4 w-4 text-[#25b84c]" />
                    ) : (
                      <VolumeX className="h-4 w-4 text-[#8a8a8a]" />
                    )}
                    UI sounds
                  </span>
                  <input
                    type="checkbox"
                    checked={soundsOn}
                    onChange={(e) => {
                      const next = e.target.checked;
                      setSoundsOn(next);
                      setSoundsEnabled(next);
                      if (next) playToggleSound();
                    }}
                    className="accent-[#dc4c3e] h-5 w-5"
                  />
                </label>

                <label className="flex items-center justify-between text-[14px] text-[#ececec]">
                  <span>Show completed tasks</span>
                  <input
                    type="checkbox"
                    checked={showCompleted}
                    onChange={(e) => setShowCompleted(e.target.checked)}
                    className="accent-[#dc4c3e] h-5 w-5"
                  />
                </label>
              </div>

              <div className="rounded-xl border border-[#343434] bg-[#252525] p-4 space-y-3">
                <p className="inline-flex items-center gap-2 text-[13.5px] font-semibold text-white">
                  <Bell className="h-4 w-4 text-[#dc4c3e]" />
                  Default reminder times
                </p>
                <div className="flex flex-wrap gap-2">
                  {defaultNotifyMinutes.map((m) => (
                    <span
                      key={m}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#424242] bg-[#323232] px-2.5 py-1 text-[12.5px] font-medium text-[#e0e0e0]"
                    >
                      {formatMinutes(m)}
                      <button
                        type="button"
                        onClick={() => {
                          playToggleSound();
                          updateDefaultNotifyMinutes(
                            defaultNotifyMinutes.filter((t) => t !== m)
                          );
                        }}
                        className="text-[#8a8a8a] hover:text-white"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </span>
                  ))}
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="time"
                    value={newDefaultTime}
                    onChange={(e) => setNewDefaultTime(e.target.value)}
                    className="h-9 flex-1 rounded-lg border border-[#3c3c3c] bg-[#202020] px-2.5 text-[13px] text-[#e6e6e6] outline-none [color-scheme:dark]"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const mins = timeInputToMinutes(newDefaultTime);
                      if (mins === null) return;
                      playAddSound();
                      updateDefaultNotifyMinutes([...defaultNotifyMinutes, mins]);
                    }}
                    className="inline-flex h-9 items-center gap-1 rounded-lg bg-[#dc4c3e] px-3 text-[13px] font-semibold text-white"
                  >
                    <Plus className="h-4 w-4" />
                    Add
                  </button>
                </div>
              </div>

              <button
                type="button"
                onClick={() => void flushSync()}
                className="flex h-11 w-full items-center justify-center gap-2 rounded-xl border border-[#363636] bg-[#262626] text-[14px] font-medium text-white active:bg-[#323232]"
              >
                {syncing ? (
                  <RefreshCw className="h-4 w-4 animate-spin text-[#dc4c3e]" />
                ) : (
                  <Cloud className="h-4 w-4 text-[#25b84c]" />
                )}
                <span>{syncing ? "Syncing..." : "Sync with database now"}</span>
              </button>
            </motion.div>
          )}
        </AnimatePresence>
      </main>

      {/* Mobile Bottom Navigation Bar: To-Do | Completed | Reminders | Settings */}
      <nav className="fixed bottom-0 inset-x-0 z-30 flex md:hidden items-center justify-around border-t border-[#2f2f2f] bg-[#1e1e1e]/95 backdrop-blur-md pt-1.5 pb-[calc(8px+env(safe-area-inset-bottom))]">
        {(
          [
            { key: "board", label: "To-Do", icon: Columns3 },
            { key: "completed", label: "Completed", icon: CheckCircle2 },
            { key: "reminders", label: "Reminders", icon: Bell },
            { key: "settings", label: "Settings", icon: Settings },
          ] as const
        ).map((item) => {
          const active = view === item.key || (item.key === "board" && view === "calendar");
          const Icon = item.icon;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => {
                if (view !== item.key) playToggleSound();
                setView(item.key);
              }}
              className={`flex flex-col items-center gap-0.5 px-3 py-1 text-[10.5px] font-medium transition-colors ${
                active ? "text-[#dc4c3e]" : "text-[#8a8a8a]"
              }`}
            >
              <Icon className="h-5 w-5" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Quick Add / Edit Modal */}
      <TaskModal
        open={modalOpen}
        mode={modalMode}
        initialTask={editingTask}
        defaultBucket={modalDefaultBucket}
        defaultDueDate={modalDefaultDueDate ?? todayKey}
        onClose={() => setModalOpen(false)}
        onSave={updateTask}
        onDelete={deleteTask}
      />
    </div>
  );
}
