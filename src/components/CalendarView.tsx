"use client";

import React, { useMemo, useState } from "react";
import {
  DndContext,
  DragEndEvent,
  DragOverlay,
  DragStartEvent,
  PointerSensor,
  TouchSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import { SortableContext, verticalListSortingStrategy } from "@dnd-kit/sortable";
import {
  addMonths,
  eachDayOfInterval,
  endOfMonth,
  endOfWeek,
  format,
  isSameMonth,
  isToday,
  startOfMonth,
  startOfWeek,
  subMonths,
} from "date-fns";
import { motion } from "framer-motion";
import { Check, ChevronLeft, ChevronRight, Plus } from "lucide-react";
import type { TaskItem, TaskPriority } from "@/lib/types";
import { PRIORITY_META } from "@/lib/types";
import { formatColumnHeader, getDateKey, getTodayKey } from "@/lib/dates";
import { TaskCard } from "./TaskCard";
import { InlineTaskComposer } from "./InlineTaskComposer";

interface CalendarViewProps {
  tasks: TaskItem[];
  showCompleted: boolean;
  onAddTask: (data: {
    title: string;
    description: string;
    priority: TaskPriority;
    label: string;
    bucket: "WEEKLY" | "DATE";
    dueDate: string | null;
  }) => void;
  onMoveTaskToDate: (taskId: string, dateKey: string) => void;
  onToggleComplete: (id: string) => void;
  onEditTask: (task: TaskItem) => void;
  onDeleteTask: (id: string) => void;
}

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function CalendarPill({
  task,
  onToggleComplete,
  onEdit,
}: {
  task: TaskItem;
  onToggleComplete: (id: string) => void;
  onEdit: (task: TaskItem) => void;
}) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: `cal-${task.id}`,
    data: { task },
  });

  const pMeta = PRIORITY_META[task.priority] ?? PRIORITY_META[4];

  return (
    <div
      ref={setNodeRef}
      {...attributes}
      {...listeners}
      onClick={(e) => {
        if ((e.target as HTMLElement).closest("button")) return;
        e.stopPropagation();
        onEdit(task);
      }}
      className={`group/pill flex items-center gap-1.5 rounded-md px-1.5 py-1 text-[11px] leading-tight transition-colors touch-none cursor-grab active:cursor-grabbing ${
        isDragging
          ? "opacity-30"
          : task.completed
            ? "bg-[#262626]/60 text-[#666] line-through"
            : "bg-[#2c2c2c] hover:bg-[#363636] text-[#e6e6e6]"
      }`}
    >
      <button
        type="button"
        aria-label="Toggle complete"
        onClick={(e) => {
          e.stopPropagation();
          onToggleComplete(task.id);
        }}
        className="flex h-3 w-3 shrink-0 items-center justify-center rounded-full border cursor-pointer"
        style={{
          borderColor: task.completed ? "#25b84c" : pMeta.border,
          backgroundColor: task.completed ? "#25b84c" : "transparent",
        }}
      >
        {task.completed && <Check className="h-2 w-2 text-white stroke-[3]" />}
      </button>
      <span className="truncate">{task.title}</span>
    </div>
  );
}

function CalendarCell({
  date,
  isCurrentMonth,
  isSelected,
  dayTasks,
  onSelect,
  onQuickAdd,
  onToggleComplete,
  onEdit,
}: {
  date: Date;
  isCurrentMonth: boolean;
  isSelected: boolean;
  dayTasks: TaskItem[];
  onSelect: () => void;
  onQuickAdd: () => void;
  onToggleComplete: (id: string) => void;
  onEdit: (task: TaskItem) => void;
}) {
  const dateKey = getDateKey(date);
  const { setNodeRef, isOver } = useDroppable({
    id: `cell-${dateKey}`,
    data: { dateKey },
  });
  const today = isToday(date);

  const visibleTasks = dayTasks.slice(0, 3);
  const overflowCount = dayTasks.length - visibleTasks.length;

  return (
    <div
      ref={setNodeRef}
      onClick={onSelect}
      className={`group relative flex min-h-[116px] flex-col border-b border-r border-[#2e2e2e] p-1.5 transition-colors cursor-pointer ${
        isOver
          ? "bg-[#dc4c3e]/12 ring-1 ring-inset ring-[#dc4c3e]/70"
          : isSelected
            ? "bg-[#282525]"
            : isCurrentMonth
              ? "bg-[#1e1e1e] hover:bg-[#242424]"
              : "bg-[#191919] text-[#555] hover:bg-[#202020]"
      }`}
    >
      <div className="mb-1 flex items-center justify-between px-0.5">
        <span
          className={`inline-flex h-6 min-w-6 items-center justify-center rounded-full px-1 text-[12px] font-medium tabular-nums ${
            today
              ? "bg-[#dc4c3e] text-white font-semibold"
              : isCurrentMonth
                ? "text-[#d4d4d4]"
                : "text-[#5c5c5c]"
          }`}
        >
          {format(date, "d")}
        </span>
        <button
          type="button"
          aria-label={`Add task for ${format(date, "d MMM")}`}
          onClick={(e) => {
            e.stopPropagation();
            onQuickAdd();
          }}
          className="opacity-0 group-hover:opacity-100 flex h-5 w-5 items-center justify-center rounded text-[#8a8a8a] hover:bg-[#3a3a3a] hover:text-white transition-all cursor-pointer"
        >
          <Plus className="h-3.5 w-3.5" />
        </button>
      </div>

      <div className="flex flex-1 flex-col gap-1 overflow-hidden">
        {visibleTasks.map((task) => (
          <CalendarPill
            key={task.id}
            task={task}
            onToggleComplete={onToggleComplete}
            onEdit={onEdit}
          />
        ))}
        {overflowCount > 0 && (
          <span className="px-1.5 text-[10.5px] font-medium text-[#8a8a8a]">
            +{overflowCount} more
          </span>
        )}
      </div>
    </div>
  );
}

function SelectedDayPanel({
  selectedDateKey,
  selectedHeader,
  selectedDayTasks,
  composerOpen,
  onOpenComposer,
  onCloseComposer,
  onAddTask,
  onToggleComplete,
  onEditTask,
  onDeleteTask,
}: {
  selectedDateKey: string;
  selectedHeader: { title: string; isToday: boolean; isTomorrow: boolean };
  selectedDayTasks: TaskItem[];
  composerOpen: boolean;
  onOpenComposer: () => void;
  onCloseComposer: () => void;
  onAddTask: (data: {
    title: string;
    description: string;
    priority: TaskPriority;
    label: string;
    bucket: "WEEKLY" | "DATE";
    dueDate: string | null;
  }) => void;
  onToggleComplete: (id: string) => void;
  onEditTask: (task: TaskItem) => void;
  onDeleteTask: (id: string) => void;
}) {
  const { setNodeRef, isOver } = useDroppable({
    id: `panel-${selectedDateKey}`,
    data: { dateKey: selectedDateKey, target: "panel" },
  });

  return (
    <motion.div
      ref={setNodeRef}
      layout
      className={`flex w-full lg:w-[320px] shrink-0 flex-col rounded-xl border p-4 transition-colors duration-150 ${
        isOver
          ? "border-[#dc4c3e]/70 bg-[#2a2323] ring-1 ring-[#dc4c3e]/50"
          : "border-[#323232] bg-[#232323]"
      }`}
    >
      <div className="mb-3 flex items-center justify-between">
        <div>
          <h3 className="text-[14px] font-semibold text-white">
            {selectedHeader.title}
          </h3>
          <p className="text-[11.5px] text-[#848484]">
            {selectedDayTasks.length}{" "}
            {selectedDayTasks.length === 1 ? "task" : "tasks"} · Drag between calendar &amp; list
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenComposer}
          className="flex h-7 w-7 items-center justify-center rounded-md bg-[#dc4c3e] text-white hover:bg-[#e5594c] transition-colors cursor-pointer"
          aria-label="Add task for selected date"
        >
          <Plus className="h-4 w-4" />
        </button>
      </div>

      <div className="custom-scrollbar flex-1 space-y-2 overflow-y-auto pr-0.5">
        <SortableContext
          items={selectedDayTasks.map((t) => t.id)}
          strategy={verticalListSortingStrategy}
        >
          {selectedDayTasks.map((task) => (
            <TaskCard
              key={task.id}
              task={task}
              onToggleComplete={onToggleComplete}
              onEdit={onEditTask}
              onDelete={onDeleteTask}
            />
          ))}
        </SortableContext>

        {selectedDayTasks.length === 0 && !composerOpen && (
          <div className="rounded-[10px] border border-dashed border-[#383838] px-3 py-6 text-center">
            <p className="text-[12px] text-[#707070]">
              {isOver ? "Drop task here" : "Nothing scheduled for this day"}
            </p>
          </div>
        )}

        <div className="pt-1">
          <InlineTaskComposer
            isOpen={composerOpen}
            onOpen={onOpenComposer}
            onClose={onCloseComposer}
            onSubmit={(data) =>
              onAddTask({
                ...data,
                bucket: "DATE",
                dueDate: selectedDateKey,
              })
            }
            targetLabel={
              selectedHeader.isToday
                ? "Today"
                : selectedHeader.isTomorrow
                  ? "Tomorrow"
                  : selectedHeader.title.split(" · ")[0]
            }
            isToday={selectedHeader.isToday}
          />
        </div>
      </div>
    </motion.div>
  );
}

export function CalendarView({
  tasks,
  showCompleted,
  onAddTask,
  onMoveTaskToDate,
  onToggleComplete,
  onEditTask,
  onDeleteTask,
}: CalendarViewProps) {
  const [currentMonth, setCurrentMonth] = useState(() => startOfMonth(new Date()));
  const [selectedDateKey, setSelectedDateKey] = useState<string>(getTodayKey());
  const [composerOpen, setComposerOpen] = useState(false);
  const [activeTask, setActiveTask] = useState<TaskItem | null>(null);

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: 6 },
    }),
    useSensor(TouchSensor, {
      activationConstraint: { delay: 140, tolerance: 8 },
    })
  );

  const calendarDays = useMemo(() => {
    const start = startOfWeek(startOfMonth(currentMonth));
    const end = endOfWeek(endOfMonth(currentMonth));
    return eachDayOfInterval({ start, end });
  }, [currentMonth]);

  const tasksByDate = useMemo(() => {
    const map = new Map<string, TaskItem[]>();
    for (const task of tasks) {
      if (task.bucket !== "DATE" || !task.dueDate) continue;
      if (!showCompleted && task.completed) continue;
      const list = map.get(task.dueDate) ?? [];
      list.push(task);
      map.set(task.dueDate, list);
    }
    return map;
  }, [tasks, showCompleted]);

  const selectedDayTasks = useMemo(() => {
    return (tasksByDate.get(selectedDateKey) ?? []).sort((a, b) => a.position - b.position);
  }, [tasksByDate, selectedDateKey]);

  const selectedHeader = formatColumnHeader(selectedDateKey);

  const handleDragStart = (event: DragStartEvent) => {
    const task = event.active.data.current?.task as TaskItem | undefined;
    if (task) setActiveTask(task);
  };

  const handleDragEnd = (event: DragEndEvent) => {
    const task = event.active.data.current?.task as TaskItem | undefined;
    const overData = event.over?.data.current as
      | { dateKey?: string; task?: TaskItem }
      | undefined;
    const targetDateKey = overData?.dateKey ?? overData?.task?.dueDate ?? undefined;
    setActiveTask(null);
    if (task && targetDateKey && task.dueDate !== targetDateKey) {
      onMoveTaskToDate(task.id, targetDateKey);
    }
  };

  return (
    <DndContext
      sensors={sensors}
      onDragStart={handleDragStart}
      onDragEnd={handleDragEnd}
    >
      <div className="flex h-full min-h-0 flex-col lg:flex-row gap-4 px-5 pb-5">
        {/* Month Grid */}
        <div className="flex min-w-0 flex-1 flex-col overflow-hidden rounded-xl border border-[#323232] bg-[#1e1e1e]">
          {/* Calendar Toolbar */}
          <div className="flex items-center justify-between border-b border-[#2e2e2e] px-4 py-3">
            <h2 className="text-[16px] font-semibold tracking-[-0.01em] text-white">
              {format(currentMonth, "MMMM yyyy")}
            </h2>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setCurrentMonth((m) => subMonths(m, 1))}
                className="flex h-7 w-7 items-center justify-center rounded-md border border-[#363636] bg-[#262626] text-[#bdbdbd] hover:bg-[#323232] hover:text-white transition-colors cursor-pointer"
                aria-label="Previous month"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => {
                  const today = new Date();
                  setCurrentMonth(startOfMonth(today));
                  setSelectedDateKey(getDateKey(today));
                }}
                className="rounded-md border border-[#363636] bg-[#262626] px-2.5 py-1 text-[12px] font-medium text-[#d4d4d4] hover:bg-[#323232] hover:text-white transition-colors cursor-pointer"
              >
                Today
              </button>
              <button
                type="button"
                onClick={() => setCurrentMonth((m) => addMonths(m, 1))}
                className="flex h-7 w-7 items-center justify-center rounded-md border border-[#363636] bg-[#262626] text-[#bdbdbd] hover:bg-[#323232] hover:text-white transition-colors cursor-pointer"
                aria-label="Next month"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Weekday Headers */}
          <div className="grid grid-cols-7 border-b border-[#2e2e2e] bg-[#232323]">
            {WEEKDAYS.map((day) => (
              <div
                key={day}
                className="border-r border-[#2e2e2e] last:border-r-0 px-2 py-2 text-center text-[11px] font-medium uppercase tracking-wider text-[#8a8a8a]"
              >
                {day}
              </div>
            ))}
          </div>

          {/* Days Grid */}
          <div className="custom-scrollbar grid flex-1 grid-cols-7 overflow-y-auto">
            {calendarDays.map((date) => {
              const dateKey = getDateKey(date);
              return (
                <CalendarCell
                  key={dateKey}
                  date={date}
                  isCurrentMonth={isSameMonth(date, currentMonth)}
                  isSelected={selectedDateKey === dateKey}
                  dayTasks={tasksByDate.get(dateKey) ?? []}
                  onSelect={() => {
                    setSelectedDateKey(dateKey);
                    setComposerOpen(false);
                  }}
                  onQuickAdd={() => {
                    setSelectedDateKey(dateKey);
                    setComposerOpen(true);
                  }}
                  onToggleComplete={onToggleComplete}
                  onEdit={onEditTask}
                />
              );
            })}
          </div>
        </div>

        {/* Selected Day Panel (droppable + draggable cards) */}
        <SelectedDayPanel
          selectedDateKey={selectedDateKey}
          selectedHeader={selectedHeader}
          selectedDayTasks={selectedDayTasks}
          composerOpen={composerOpen}
          onOpenComposer={() => setComposerOpen(true)}
          onCloseComposer={() => setComposerOpen(false)}
          onAddTask={onAddTask}
          onToggleComplete={onToggleComplete}
          onEditTask={onEditTask}
          onDeleteTask={onDeleteTask}
        />
      </div>

      <DragOverlay dropAnimation={null}>
        {activeTask ? (
          <div className="w-[240px]">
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
  );
}
