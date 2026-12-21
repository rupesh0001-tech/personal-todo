"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  DndContext,
  DragEndEvent,
  DragMoveEvent,
  DragOverlay,
  DragStartEvent,
  MouseSensor,
  TouchSensor,
  closestCorners,
  useDroppable,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import { SortableContext, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { AnimatePresence, motion } from "framer-motion";
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Columns3,
  Plus,
  RotateCcw,
  Sparkles,
} from "lucide-react";
import type { TaskBucket, TaskItem, TaskPriority } from "@/lib/types";
import {
  formatColumnHeader,
  getOffsetDateKey,
  getTodayKey,
  isOverdueDate,
} from "@/lib/dates";
import { playDropSound, playToggleSound } from "@/lib/sounds";
import { TaskCard } from "./TaskCard";
import { CalendarView } from "./CalendarView";

interface MobileTodoViewProps {
  tasks: TaskItem[];
  showCompleted: boolean;
  onAddTask: (data: {
    title: string;
    description: string;
    bucket: TaskBucket;
    dueDate: string | null;
    priority: TaskPriority;
    label: string;
  }) => void;
  onOpenCreateTask: (bucket: TaskBucket, dueDate: string | null) => void;
  onMoveTask: (id: string, bucket: TaskBucket, dueDate: string | null) => void;
  onMoveTaskToDate: (id: string, dateKey: string) => void;
  onToggleComplete: (id: string) => void;
  onEditTask: (task: TaskItem) => void;
  onDeleteTask: (id: string) => void;
  onRescheduleOverdue: () => void;
}

const TOTAL_DAYS = 14;
const SPLIT_STORAGE_KEY = "taskflow_weekly_split_v1";

const slideVariants = {
  enter: (dir: number) => ({
    x: dir > 0 ? 48 : -48,
    opacity: 0,
  }),
  center: {
    x: 0,
    opacity: 1,
  },
  exit: (dir: number) => ({
    x: dir > 0 ? -48 : 48,
    opacity: 0,
  }),
};

function DroppableZone({
  id,
  children,
  className = "",
  style,
}: {
  id: string;
  children: React.ReactNode;
  className?: string;
  style?: React.CSSProperties;
}) {
  const { setNodeRef, isOver } = useDroppable({ id });
  return (
    <div
      ref={setNodeRef}
      style={style}
      className={`${className} ${isOver ? "ring-1 ring-[#dc4c3e]/80 bg-[#2a2122]" : ""}`}
    >
      {children}
    </div>
  );
}

export function MobileTodoView({
  tasks,
  showCompleted,
  onAddTask,
  onOpenCreateTask,
  onMoveTask,
  onMoveTaskToDate,
  onToggleComplete,
  onEditTask,
  onDeleteTask,
  onRescheduleOverdue,
}: MobileTodoViewProps) {
  const [subView, setSubView] = useState<"tasks" | "calendar">("tasks");
  const [dayIndex, setDayIndex] = useState(0);
  const [direction, setDirection] = useState<1 | -1>(1);
  const [activeTask, setActiveTask] = useState<TaskItem | null>(null);
  const [edgeHint, setEdgeHint] = useState<"left" | "right" | null>(null);
  const [weeklyPct, setWeeklyPct] = useState(38);

  const containerRef = useRef<HTMLDivElement>(null);
  const edgeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const swipeStartRef = useRef<{ x: number; y: number } | null>(null);
  const resizingRef = useRef(false);

  useEffect(() => {
    try {
      const saved = Number(localStorage.getItem(SPLIT_STORAGE_KEY));
      if (Number.isFinite(saved) && saved >= 16 && saved <= 65) {
        setWeeklyPct(saved);
      }
    } catch {
      // ignore
    }
  }, []);

  const persistSplit = (pct: number) => {
    try {
      localStorage.setItem(SPLIT_STORAGE_KEY, String(Math.round(pct)));
    } catch {
      // ignore
    }
  };

  const todayKey = getTodayKey();
  const dayKeys = useMemo(
    () => Array.from({ length: TOTAL_DAYS }, (_, i) => getOffsetDateKey(i)),
    []
  );
  const currentDayKey = dayKeys[dayIndex] ?? todayKey;
  const currentHeader = formatColumnHeader(currentDayKey);

  // MouseSensor for desktop/web, TouchSensor for mobile — never PointerSensor+TouchSensor together!
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 180, tolerance: 8 } })
  );

  const goToDay = (nextIdx: number) => {
    const clamped = Math.max(0, Math.min(TOTAL_DAYS - 1, nextIdx));
    if (clamped === dayIndex) return;
    setDirection(clamped > dayIndex ? 1 : -1);
    setDayIndex(clamped);
    playToggleSound();
  };

  const { weeklyActive, overdueActive, currentDayActive, currentDayDone } = useMemo(() => {
    const sorted = [...tasks].sort((a, b) => a.position - b.position);
    return {
      weeklyActive: sorted.filter((t) => t.bucket === "WEEKLY" && !t.completed),
      overdueActive: sorted.filter(
        (t) => t.bucket === "DATE" && !t.completed && isOverdueDate(t.dueDate)
      ),
      currentDayActive: sorted.filter(
        (t) =>
          t.bucket === "DATE" &&
          !t.completed &&
          !isOverdueDate(t.dueDate) &&
          (t.dueDate ?? todayKey) === currentDayKey
      ),
      currentDayDone: sorted.filter(
        (t) =>
          t.bucket === "DATE" &&
          t.completed &&
          (t.dueDate ?? todayKey) === currentDayKey
      ),
    };
  }, [tasks, currentDayKey, todayKey]);

  const clearEdgeTimer = () => {
    if (edgeTimerRef.current) {
      clearTimeout(edgeTimerRef.current);
      edgeTimerRef.current = null;
    }
    setEdgeHint(null);
  };

  useEffect(() => () => clearEdgeTimer(), []);

  // Drag the horizontal divider between Weekly and Today to resize dynamically
  const handleDividerPointerDown = (e: React.PointerEvent) => {
    e.preventDefault();
    e.stopPropagation();
    resizingRef.current = true;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };

  const handleDividerPointerMove = (e: React.PointerEvent) => {
    if (!resizingRef.current || !containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    const rawPct = ((e.clientY - rect.top) / rect.height) * 100;
    setWeeklyPct(Math.max(16, Math.min(64, rawPct)));
  };

  const handleDividerPointerUp = (e: React.PointerEvent) => {
    if (!resizingRef.current) return;
    resizingRef.current = false;
    try {
      (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    persistSplit(weeklyPct);
  };

  const handleDragStart = (event: DragStartEvent) => {
    swipeStartRef.current = null;
    const found = tasks.find((t) => t.id === event.active.id);
    if (found) setActiveTask(found);
  };

  const handleDragMove = (event: DragMoveEvent) => {
    const rect = event.active.rect.current.translated;
    if (!rect) return;
    const centerX = rect.left + rect.width / 2;
    const width = window.innerWidth;

    const nearRight = centerX > width - 56 && dayIndex < TOTAL_DAYS - 1;
    const nearLeft = centerX < 56 && dayIndex > 0;

    if (nearRight) {
      if (edgeHint !== "right") {
        clearEdgeTimer();
        setEdgeHint("right");
        edgeTimerRef.current = setTimeout(() => {
          setDirection(1);
          setDayIndex((idx) => Math.min(TOTAL_DAYS - 1, idx + 1));
          playToggleSound();
          setEdgeHint(null);
          edgeTimerRef.current = null;
        }, 420);
      }
    } else if (nearLeft) {
      if (edgeHint !== "left") {
        clearEdgeTimer();
        setEdgeHint("left");
        edgeTimerRef.current = setTimeout(() => {
          setDirection(-1);
          setDayIndex((idx) => Math.max(0, idx - 1));
          playToggleSound();
          setEdgeHint(null);
          edgeTimerRef.current = null;
        }, 420);
      }
    } else if (edgeHint !== null) {
      clearEdgeTimer();
    }
  };

  const handleDragEnd = (event: DragEndEvent) => {
    clearEdgeTimer();
    const draggedId = String(event.active.id);
    const overId = event.over ? String(event.over.id) : null;
    setActiveTask(null);
    if (!overId) return;

    if (overId === "MOBILE_WEEKLY") {
      onMoveTask(draggedId, "WEEKLY", null);
      playDropSound();
      return;
    }

    if (overId.startsWith("MOBILE_DAY:")) {
      const targetDate = overId.slice("MOBILE_DAY:".length);
      onMoveTask(draggedId, "DATE", targetDate);
      playDropSound();
      return;
    }

    const overTask = tasks.find((t) => t.id === overId);
    if (overTask) {
      onMoveTask(draggedId, overTask.bucket, overTask.dueDate);
      playDropSound();
    }
  };

  // Symmetric horizontal swipe on the Day section ONLY (Weekly stays pinned!)
  const handleSwipeStart = (e: React.TouchEvent) => {
    if (activeTask || resizingRef.current) return;
    const target = e.target as HTMLElement;
    if (target.closest("button")) return;
    const t = e.touches[0];
    swipeStartRef.current = { x: t.clientX, y: t.clientY };
  };

  const handleSwipeEnd = (e: React.TouchEvent) => {
    if (!swipeStartRef.current || activeTask || resizingRef.current) {
      swipeStartRef.current = null;
      return;
    }
    const t = e.changedTouches[0];
    const dx = t.clientX - swipeStartRef.current.x;
    const dy = t.clientY - swipeStartRef.current.y;
    swipeStartRef.current = null;

    if (Math.abs(dx) > 44 && Math.abs(dx) > Math.abs(dy) * 1.15) {
      if (dx < 0) {
        goToDay(dayIndex + 1);
      } else {
        goToDay(dayIndex - 1);
      }
    }
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      {/* Compact Tasks / Calendar switcher */}
      <div className="flex items-center justify-between px-3.5 pb-2.5 shrink-0">
        <div className="relative flex items-center rounded-lg border border-[#323232] bg-[#252525] p-0.5">
          {(["tasks", "calendar"] as const).map((mode) => {
            const active = subView === mode;
            return (
              <button
                key={mode}
                type="button"
                onClick={() => {
                  if (subView !== mode) playToggleSound();
                  setSubView(mode);
                }}
                className={`relative z-10 flex h-7 items-center gap-1.5 rounded-md px-3 text-[12px] font-medium transition-colors ${
                  active ? "text-white" : "text-[#8e8e8e]"
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="mobileTodoSubView"
                    transition={{ type: "spring", stiffness: 420, damping: 32 }}
                    className="absolute inset-0 -z-10 rounded-md bg-[#363636]"
                  />
                )}
                {mode === "tasks" ? (
                  <Columns3 className="h-3.5 w-3.5" />
                ) : (
                  <CalendarDays className="h-3.5 w-3.5" />
                )}
                <span className="capitalize">{mode}</span>
              </button>
            );
          })}
        </div>

        {subView === "tasks" && overdueActive.length > 0 && (
          <button
            type="button"
            onClick={onRescheduleOverdue}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#dc4c3e]/40 bg-[#dc4c3e]/12 px-2.5 text-[11.5px] font-medium text-[#ff7066]"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>{overdueActive.length} overdue</span>
          </button>
        )}
      </div>

      {subView === "calendar" ? (
        <div className="min-h-0 flex-1 overflow-y-auto">
          <CalendarView
            tasks={tasks}
            showCompleted={showCompleted}
            onAddTask={onAddTask}
            onMoveTaskToDate={onMoveTaskToDate}
            onToggleComplete={onToggleComplete}
            onEditTask={onEditTask}
            onDeleteTask={onDeleteTask}
          />
        </div>
      ) : (
        <DndContext
          sensors={sensors}
          collisionDetection={closestCorners}
          onDragStart={handleDragStart}
          onDragMove={handleDragMove}
          onDragEnd={handleDragEnd}
          onDragCancel={clearEdgeTimer}
        >
          <div ref={containerRef} className="flex min-h-0 flex-1 flex-col px-3.5 pb-1">
            {/* TOP FIXED SECTION: Weekly Tasks (resizable height) */}
            <DroppableZone
              id="MOBILE_WEEKLY"
              style={{ height: `${weeklyPct}%` }}
              className="flex shrink-0 flex-col rounded-2xl border border-[#353242] bg-[#212026]/95 p-3 transition-colors min-h-[104px]"
            >
              <div className="mb-2.5 flex items-center justify-between shrink-0">
                <div className="flex items-center gap-2">
                  <span className="flex h-6 w-6 items-center justify-center rounded-md bg-[#7c5cff]/20 text-[#b5a3ff]">
                    <Sparkles className="h-3.5 w-3.5" />
                  </span>
                  <h2 className="text-[15px] font-semibold tracking-[-0.01em] text-white">
                    Weekly
                  </h2>
                  <span className="rounded-md bg-[#2d2b38] px-1.5 py-0.5 text-[11px] font-medium text-[#9f9cb3] tabular-nums">
                    {weeklyActive.length}
                  </span>
                </div>

                <button
                  type="button"
                  aria-label="Add weekly task"
                  onClick={() => {
                    playToggleSound();
                    onOpenCreateTask("WEEKLY", null);
                  }}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-[#dc4c3e] text-white active:bg-[#e5594c] transition-colors"
                >
                  <Plus className="h-4 w-4 stroke-[2.5]" />
                </button>
              </div>

              <div className="custom-scrollbar flex-1 overflow-y-auto space-y-2 pr-0.5">
                <SortableContext
                  items={weeklyActive.map((t) => t.id)}
                  strategy={verticalListSortingStrategy}
                >
                  {weeklyActive.map((task) => (
                    <TaskCard
                      key={task.id}
                      task={task}
                      onToggleComplete={onToggleComplete}
                      onEdit={onEditTask}
                      onDelete={onDeleteTask}
                      onMoveTask={onMoveTask}
                    />
                  ))}
                </SortableContext>

                {weeklyActive.length === 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      playToggleSound();
                      onOpenCreateTask("WEEKLY", null);
                    }}
                    className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-[#383645] py-4 text-[12.5px] text-[#838099]"
                  >
                    <Plus className="h-3.5 w-3.5 text-[#dc4c3e]" />
                    <span>Add a weekly goal</span>
                  </button>
                )}
              </div>
            </DroppableZone>

            {/* RESIZABLE DRAG DIVIDER between Weekly & Today */}
            <div
              role="separator"
              aria-orientation="horizontal"
              aria-label="Drag to resize Weekly and Today sections"
              onPointerDown={handleDividerPointerDown}
              onPointerMove={handleDividerPointerMove}
              onPointerUp={handleDividerPointerUp}
              onPointerCancel={handleDividerPointerUp}
              className="flex h-5 shrink-0 items-center justify-center cursor-row-resize touch-none select-none"
            >
              <div className="h-1 w-12 rounded-full bg-[#4a4a4a] active:bg-[#dc4c3e] transition-colors" />
            </div>

            {/* BOTTOM SWIPEABLE SECTION: Today -> Tomorrow -> Day After Tomorrow... */}
            <div
              className="relative flex min-h-0 flex-1 flex-col overflow-hidden touch-pan-y"
              onTouchStart={handleSwipeStart}
              onTouchEnd={handleSwipeEnd}
            >
              <AnimatePresence>
                {edgeHint === "right" && (
                  <motion.div
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    className="pointer-events-none fixed right-2 top-[64%] z-40 rounded-full bg-[#dc4c3e] p-2 text-white shadow-lg"
                  >
                    <ChevronRight className="h-5 w-5" />
                  </motion.div>
                )}
                {edgeHint === "left" && (
                  <motion.div
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    className="pointer-events-none fixed left-2 top-[64%] z-40 rounded-full bg-[#dc4c3e] p-2 text-white shadow-lg"
                  >
                    <ChevronLeft className="h-5 w-5" />
                  </motion.div>
                )}
              </AnimatePresence>

              <AnimatePresence mode="popLayout" initial={false} custom={direction}>
                <motion.div
                  key={currentDayKey}
                  custom={direction}
                  variants={slideVariants}
                  initial="enter"
                  animate="center"
                  exit="exit"
                  transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
                  className="flex h-full min-h-0 flex-col"
                >
                  <DroppableZone
                    id={`MOBILE_DAY:${currentDayKey}`}
                    className="flex h-full min-h-0 flex-col rounded-2xl border border-[#343434] bg-[#222222]/95 p-3 transition-colors"
                  >
                    {/* Crisp Day Header with symmetric chevrons & icon-only h-8 w-8 '+' */}
                    <div className="mb-2.5 flex items-center justify-between gap-2 shrink-0">
                      <div className="flex items-center gap-1 min-w-0">
                        <button
                          type="button"
                          disabled={dayIndex === 0}
                          onClick={() => goToDay(dayIndex - 1)}
                          className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[#9a9a9a] disabled:opacity-20 active:bg-[#323232]"
                          aria-label="Previous day"
                        >
                          <ChevronLeft className="h-4 w-4" />
                        </button>

                        <div className="flex items-center gap-2 min-w-0">
                          <h2
                            className={`truncate text-[15px] font-semibold tracking-[-0.01em] ${
                              currentHeader.isToday ? "text-white" : "text-[#e6e6e6]"
                            }`}
                          >
                            {currentHeader.title}
                          </h2>
                          <span className="shrink-0 rounded-md bg-[#2f2f2f] px-1.5 py-0.5 text-[11px] font-medium text-[#929292] tabular-nums">
                            {currentDayActive.length}
                          </span>
                        </div>

                        <button
                          type="button"
                          disabled={dayIndex >= TOTAL_DAYS - 1}
                          onClick={() => goToDay(dayIndex + 1)}
                          className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[#9a9a9a] disabled:opacity-20 active:bg-[#323232]"
                          aria-label="Next day"
                        >
                          <ChevronRight className="h-4 w-4" />
                        </button>
                      </div>

                      <button
                        type="button"
                        aria-label="Add task"
                        onClick={() => {
                          playToggleSound();
                          onOpenCreateTask("DATE", currentDayKey);
                        }}
                        className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#dc4c3e] text-white active:bg-[#e5594c] transition-colors"
                      >
                        <Plus className="h-4 w-4 stroke-[2.5]" />
                      </button>
                    </div>

                    {/* Active Day Tasks */}
                    <div className="custom-scrollbar flex-1 overflow-y-auto space-y-2 pr-0.5">
                      <SortableContext
                        items={currentDayActive.map((t) => t.id)}
                        strategy={verticalListSortingStrategy}
                      >
                        {currentDayActive.map((task) => (
                          <TaskCard
                            key={task.id}
                            task={task}
                            onToggleComplete={onToggleComplete}
                            onEdit={onEditTask}
                            onDelete={onDeleteTask}
                            onMoveTask={onMoveTask}
                          />
                        ))}
                      </SortableContext>

                      {currentDayActive.length === 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            playToggleSound();
                            onOpenCreateTask("DATE", currentDayKey);
                          }}
                          className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-[#343434] py-7 text-[12.5px] text-[#787878]"
                        >
                          <Plus className="h-3.5 w-3.5 text-[#dc4c3e]" />
                          <span>
                            Add task for{" "}
                            {currentHeader.isToday
                              ? "today"
                              : currentHeader.isTomorrow
                                ? "tomorrow"
                                : currentHeader.title.split(" · ")[0]}
                          </span>
                        </button>
                      )}

                      {showCompleted && currentDayDone.length > 0 && (
                        <div className="pt-2 space-y-2 opacity-75">
                          <p className="px-1 text-[11px] font-medium text-[#757575]">
                            Completed ({currentDayDone.length})
                          </p>
                          {currentDayDone.map((task) => (
                            <TaskCard
                              key={task.id}
                              task={task}
                              onToggleComplete={onToggleComplete}
                              onEdit={onEditTask}
                              onDelete={onDeleteTask}
                              onMoveTask={onMoveTask}
                            />
                          ))}
                        </div>
                      )}
                    </div>
                  </DroppableZone>
                </motion.div>
              </AnimatePresence>
            </div>
          </div>

          <DragOverlay dropAnimation={null}>
            {activeTask ? (
              <div className="w-[82vw] max-w-[320px]">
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
      )}
    </div>
  );
}
