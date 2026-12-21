"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  DndContext,
  DragEndEvent,
  DragMoveEvent,
  DragOverlay,
  DragStartEvent,
  PointerSensor,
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
import { InlineTaskComposer } from "./InlineTaskComposer";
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
  onMoveTask: (id: string, bucket: TaskBucket, dueDate: string | null) => void;
  onMoveTaskToDate: (id: string, dateKey: string) => void;
  onToggleComplete: (id: string) => void;
  onEditTask: (task: TaskItem) => void;
  onDeleteTask: (id: string) => void;
  onRescheduleOverdue: () => void;
}

const TOTAL_DAYS = 14;

function DroppableZone({
  id,
  children,
  className = "",
}: {
  id: string;
  children: React.ReactNode;
  className?: string;
}) {
  const { setNodeRef, isOver } = useDroppable({ id });
  return (
    <div
      ref={setNodeRef}
      className={`${className} ${isOver ? "ring-1 ring-[#dc4c3e]/70 bg-[#272222]" : ""}`}
    >
      {children}
    </div>
  );
}

export function MobileTodoView({
  tasks,
  showCompleted,
  onAddTask,
  onMoveTask,
  onMoveTaskToDate,
  onToggleComplete,
  onEditTask,
  onDeleteTask,
  onRescheduleOverdue,
}: MobileTodoViewProps) {
  const [subView, setSubView] = useState<"tasks" | "calendar">("tasks");
  const [dayIndex, setDayIndex] = useState(0);
  const [weeklyComposerOpen, setWeeklyComposerOpen] = useState(false);
  const [dayComposerOpen, setDayComposerOpen] = useState(false);
  const [activeTask, setActiveTask] = useState<TaskItem | null>(null);
  const [edgeHint, setEdgeHint] = useState<"left" | "right" | null>(null);

  const edgeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const swipeStartXRef = useRef<number | null>(null);
  const swipeStartYRef = useRef<number | null>(null);

  const todayKey = getTodayKey();
  const dayKeys = useMemo(
    () => Array.from({ length: TOTAL_DAYS }, (_, i) => getOffsetDateKey(i)),
    []
  );
  const currentDayKey = dayKeys[dayIndex] ?? todayKey;
  const currentHeader = formatColumnHeader(currentDayKey);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 220, tolerance: 8 } })
  );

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

  const handleDragStart = (event: DragStartEvent) => {
    const found = tasks.find((t) => t.id === event.active.id);
    if (found) setActiveTask(found);
  };

  const handleDragMove = (event: DragMoveEvent) => {
    const rect = event.active.rect.current.translated;
    if (!rect) return;
    const centerX = rect.left + rect.width / 2;
    const width = window.innerWidth;

    const nearRight = centerX > width - 64 && dayIndex < TOTAL_DAYS - 1;
    const nearLeft = centerX < 64 && dayIndex > 0;

    if (nearRight) {
      if (edgeHint !== "right") {
        clearEdgeTimer();
        setEdgeHint("right");
        edgeTimerRef.current = setTimeout(() => {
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

  // Horizontal swipe gesture on the day section ONLY (Weekly stays fixed!)
  const handleTouchStart = (e: React.TouchEvent) => {
    if (activeTask) return;
    const t = e.touches[0];
    swipeStartXRef.current = t.clientX;
    swipeStartYRef.current = t.clientY;
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (activeTask || swipeStartXRef.current === null || swipeStartYRef.current === null) {
      return;
    }
    const t = e.changedTouches[0];
    const dx = t.clientX - swipeStartXRef.current;
    const dy = t.clientY - swipeStartYRef.current;
    swipeStartXRef.current = null;
    swipeStartYRef.current = null;

    if (Math.abs(dx) > 55 && Math.abs(dx) > Math.abs(dy) * 1.4) {
      if (dx < 0 && dayIndex < TOTAL_DAYS - 1) {
        setDayIndex((d) => d + 1);
        setDayComposerOpen(false);
        playToggleSound();
      } else if (dx > 0 && dayIndex > 0) {
        setDayIndex((d) => d - 1);
        setDayComposerOpen(false);
        playToggleSound();
      }
    }
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      {/* Compact Tasks / Calendar switcher */}
      <div className="flex items-center justify-between px-4 pb-2">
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
            className="inline-flex h-7 items-center gap-1 rounded-md border border-[#dc4c3e]/40 bg-[#dc4c3e]/12 px-2 text-[11px] font-medium text-[#ff7066]"
          >
            <RotateCcw className="h-3 w-3" />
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
          {/* TOP FIXED SECTION: Weekly Tasks (~38% height — does NOT swipe!) */}
          <DroppableZone
            id="MOBILE_WEEKLY"
            className="mx-3 mb-2.5 flex h-[38%] shrink-0 flex-col rounded-xl border border-[#353242] bg-[#212026]/90 px-3 py-2.5 transition-colors"
          >
            <div className="mb-2 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="flex h-5 w-5 items-center justify-center rounded-md bg-[#7c5cff]/20 text-[#b5a3ff]">
                  <Sparkles className="h-3 w-3" />
                </span>
                <h2 className="text-[13.5px] font-semibold text-white">Weekly</h2>
                <span className="text-[12px] text-[#7a7a7a] tabular-nums">
                  {weeklyActive.length}
                </span>
              </div>
              <span className="text-[10.5px] text-[#737373]">Pinned</span>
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

              <InlineTaskComposer
                isOpen={weeklyComposerOpen}
                onOpen={() => setWeeklyComposerOpen(true)}
                onClose={() => setWeeklyComposerOpen(false)}
                onSubmit={(data) =>
                  onAddTask({ ...data, bucket: "WEEKLY", dueDate: null })
                }
                targetLabel="Weekly"
                isWeekly
                buttonLabel="Add weekly task"
              />
            </div>
          </DroppableZone>

          {/* BOTTOM SWIPEABLE SECTION: Today -> Tomorrow -> Day After Tomorrow... */}
          <div
            className="relative mx-3 flex min-h-0 flex-1 flex-col overflow-hidden"
            onTouchStart={handleTouchStart}
            onTouchEnd={handleTouchEnd}
          >
            {/* Visual edge hint when dragging a task to switch day */}
            <AnimatePresence>
              {edgeHint === "right" && (
                <motion.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  className="pointer-events-none fixed right-2 top-[58%] z-40 rounded-full bg-[#dc4c3e] p-2 text-white shadow-lg"
                >
                  <ChevronRight className="h-5 w-5" />
                </motion.div>
              )}
              {edgeHint === "left" && (
                <motion.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  className="pointer-events-none fixed left-2 top-[58%] z-40 rounded-full bg-[#dc4c3e] p-2 text-white shadow-lg"
                >
                  <ChevronLeft className="h-5 w-5" />
                </motion.div>
              )}
            </AnimatePresence>

            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={currentDayKey}
                initial={{ opacity: 0, x: 24 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -24 }}
                transition={{ duration: 0.16, ease: "easeOut" }}
                className="flex h-full min-h-0 flex-col"
              >
                <DroppableZone
                  id={`MOBILE_DAY:${currentDayKey}`}
                  className="flex h-full min-h-0 flex-col rounded-xl border border-[#343434] bg-[#222222]/90 px-3 py-2.5 transition-colors"
                >
                  {/* Day Header with arrows */}
                  <div className="mb-2 flex items-center justify-between">
                    <button
                      type="button"
                      disabled={dayIndex === 0}
                      onClick={() => {
                        setDayIndex((d) => Math.max(0, d - 1));
                        setDayComposerOpen(false);
                        playToggleSound();
                      }}
                      className="flex h-7 w-7 items-center justify-center rounded-md text-[#9a9a9a] disabled:opacity-25 hover:bg-[#323232]"
                      aria-label="Previous day"
                    >
                      <ChevronLeft className="h-4 w-4" />
                    </button>

                    <div className="text-center">
                      <h2
                        className={`text-[14px] font-semibold ${
                          currentHeader.isToday ? "text-white" : "text-[#e6e6e6]"
                        }`}
                      >
                        {currentHeader.title}
                      </h2>
                      <p className="text-[10.5px] text-[#7a7a7a]">
                        {currentDayActive.length} active · Swipe or drag right for next day
                      </p>
                    </div>

                    <button
                      type="button"
                      disabled={dayIndex >= TOTAL_DAYS - 1}
                      onClick={() => {
                        setDayIndex((d) => Math.min(TOTAL_DAYS - 1, d + 1));
                        setDayComposerOpen(false);
                        playToggleSound();
                      }}
                      className="flex h-7 w-7 items-center justify-center rounded-md text-[#9a9a9a] disabled:opacity-25 hover:bg-[#323232]"
                      aria-label="Next day"
                    >
                      <ChevronRight className="h-4 w-4" />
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

                    {currentDayActive.length === 0 && !dayComposerOpen && (
                      <div className="rounded-[10px] border border-dashed border-[#343434] py-6 text-center">
                        <p className="text-[12px] text-[#6d6d6d]">
                          No tasks for{" "}
                          {currentHeader.isToday
                            ? "today"
                            : currentHeader.isTomorrow
                              ? "tomorrow"
                              : currentHeader.title.split(" · ")[0]}
                        </p>
                      </div>
                    )}

                    <InlineTaskComposer
                      isOpen={dayComposerOpen}
                      onOpen={() => setDayComposerOpen(true)}
                      onClose={() => setDayComposerOpen(false)}
                      onSubmit={(data) =>
                        onAddTask({
                          ...data,
                          bucket: "DATE",
                          dueDate: currentDayKey,
                        })
                      }
                      targetLabel={
                        currentHeader.isToday
                          ? "Today"
                          : currentHeader.isTomorrow
                            ? "Tomorrow"
                            : currentHeader.title.split(" · ")[0]
                      }
                      isToday={currentHeader.isToday}
                      buttonLabel="Add task"
                    />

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
