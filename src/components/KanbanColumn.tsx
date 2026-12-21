"use client";

import React, { useState } from "react";
import { useDroppable } from "@dnd-kit/core";
import { SortableContext, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { AnimatePresence, motion } from "framer-motion";
import { CalendarDays, ChevronDown, ChevronRight, Plus, RotateCcw, Sparkles } from "lucide-react";
import type { TaskBucket, TaskItem, TaskPriority } from "@/lib/types";
import { TaskCard } from "./TaskCard";
import { InlineTaskComposer } from "./InlineTaskComposer";

interface KanbanColumnProps {
  id: string;
  title: string;
  subtitle?: string;
  tasks: TaskItem[];
  completedTasks?: TaskItem[];
  variant: "weekly" | "overdue" | "today" | "tomorrow" | "date";
  targetLabel: string;
  showCompleted: boolean;
  isComposerOpen: boolean;
  onOpenComposer: () => void;
  onCloseComposer: () => void;
  onAddTask: (data: {
    title: string;
    description: string;
    priority: TaskPriority;
    label: string;
  }) => void;
  onToggleComplete: (id: string) => void;
  onEditTask: (task: TaskItem) => void;
  onDeleteTask: (id: string) => void;
  onMoveTask?: (id: string, bucket: TaskBucket, dueDate: string | null) => void;
  onRescheduleAll?: () => void;
}

export function KanbanColumn({
  id,
  title,
  subtitle,
  tasks,
  completedTasks = [],
  variant,
  targetLabel,
  showCompleted,
  isComposerOpen,
  onOpenComposer,
  onCloseComposer,
  onAddTask,
  onToggleComplete,
  onEditTask,
  onDeleteTask,
  onMoveTask,
  onRescheduleAll,
}: KanbanColumnProps) {
  const { setNodeRef, isOver } = useDroppable({
    id,
    data: { type: "column", columnId: id },
  });

  const [completedExpanded, setCompletedExpanded] = useState(false);
  const taskIds = tasks.map((t) => t.id);

  const isWeekly = variant === "weekly";
  const isToday = variant === "today";
  const isOverdue = variant === "overdue";

  return (
    <div
      ref={setNodeRef}
      className={`flex h-full w-[300px] shrink-0 flex-col rounded-xl px-2.5 pt-2.5 pb-3 transition-colors duration-150 ${
        isOver
          ? "bg-[#272424] ring-1 ring-[#dc4c3e]/60"
          : isWeekly
            ? "bg-[#212026]/80 ring-1 ring-[#353242]/60"
            : isToday
              ? "bg-[#222222]/80 ring-1 ring-[#343434]/70"
              : "bg-transparent hover:bg-[#222222]/40"
      }`}
    >
      {/* Column Header */}
      <div className="mb-3 flex items-center justify-between px-1">
        <div className="flex items-center gap-2 min-w-0">
          {isWeekly && (
            <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-[#7c5cff]/20 text-[#b5a3ff]">
              <Sparkles className="h-3 w-3" />
            </span>
          )}
          {isToday && (
            <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-[#dc4c3e]/20 text-[#ff7066]">
              <CalendarDays className="h-3 w-3" />
            </span>
          )}
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h2
                className={`truncate text-[13.5px] font-semibold tracking-[-0.01em] ${
                  isOverdue ? "text-[#ff7066]" : isToday ? "text-white" : "text-[#e5e5e5]"
                }`}
              >
                {title}
              </h2>
              <span className="text-[12px] font-medium text-[#757575] tabular-nums">
                {tasks.length}
              </span>
            </div>
            {subtitle && (
              <p className="text-[11px] text-[#6e6e6e] leading-tight">{subtitle}</p>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {isOverdue && onRescheduleAll ? (
            <button
              type="button"
              onClick={onRescheduleAll}
              className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[12px] font-medium text-[#dc4c3e] hover:bg-[#dc4c3e]/15 transition-colors cursor-pointer"
            >
              <RotateCcw className="h-3 w-3" />
              Reschedule
            </button>
          ) : (
            <button
              type="button"
              aria-label={`Quick add task to ${title}`}
              onClick={onOpenComposer}
              className="flex h-6 w-6 items-center justify-center rounded-md text-[#7e7e7e] hover:text-white hover:bg-[#323232] transition-colors cursor-pointer"
            >
              <Plus className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      {/* Tasks List */}
      <div className="custom-scrollbar flex-1 overflow-y-auto pr-0.5 space-y-2 min-h-[120px]">
        <SortableContext items={taskIds} strategy={verticalListSortingStrategy}>
          <AnimatePresence initial={false}>
            {tasks.map((task) => (
              <motion.div
                key={task.id}
                layout
                initial={{ opacity: 0, y: 8, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, scale: 0.94, transition: { duration: 0.14 } }}
                transition={{ duration: 0.16, ease: "easeOut" }}
              >
                <TaskCard
                  task={task}
                  onToggleComplete={onToggleComplete}
                  onEdit={onEditTask}
                  onDelete={onDeleteTask}
                  onMoveTask={onMoveTask}
                  showDateBadge={isOverdue}
                />
              </motion.div>
            ))}
          </AnimatePresence>
        </SortableContext>

        {tasks.length === 0 && !isComposerOpen && !isOverdue && (
          <div className="rounded-[10px] border border-dashed border-[#333] px-3 py-5 text-center">
            <p className="text-[12px] text-[#666]">
              {isWeekly
                ? "Add weekly focus tasks here"
                : isOver
                  ? "Drop task here"
                  : "No tasks yet"}
            </p>
          </div>
        )}

        {/* Inline Plus Div / Composer */}
        {!isOverdue && (
          <div className="pt-0.5">
            <InlineTaskComposer
              isOpen={isComposerOpen}
              onOpen={onOpenComposer}
              onClose={onCloseComposer}
              onSubmit={onAddTask}
              targetLabel={targetLabel}
              isWeekly={isWeekly}
              isToday={isToday}
              buttonLabel={isWeekly ? "Add weekly task" : "Add task"}
            />
          </div>
        )}

        {/* Completed tasks collapsible section */}
        {showCompleted && completedTasks.length > 0 && (
          <div className="pt-2">
            <button
              type="button"
              onClick={() => setCompletedExpanded((prev) => !prev)}
              className="flex w-full items-center gap-1.5 px-1 py-1 text-[11.5px] font-medium text-[#707070] hover:text-[#a8a8a8] transition-colors cursor-pointer"
            >
              {completedExpanded ? (
                <ChevronDown className="h-3.5 w-3.5" />
              ) : (
                <ChevronRight className="h-3.5 w-3.5" />
              )}
              <span>Completed ({completedTasks.length})</span>
            </button>

            <AnimatePresence>
              {completedExpanded && (
                <motion.div
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: "auto" }}
                  exit={{ opacity: 0, height: 0 }}
                  className="mt-1.5 space-y-2 overflow-hidden"
                >
                  <SortableContext
                    items={completedTasks.map((t) => t.id)}
                    strategy={verticalListSortingStrategy}
                  >
                    {completedTasks.map((task) => (
                      <TaskCard
                        key={task.id}
                        task={task}
                        onToggleComplete={onToggleComplete}
                        onEdit={onEditTask}
                        onDelete={onDeleteTask}
                        onMoveTask={onMoveTask}
                        showDateBadge={isOverdue}
                      />
                    ))}
                  </SortableContext>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        )}
      </div>
    </div>
  );
}
