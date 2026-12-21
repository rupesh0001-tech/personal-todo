"use client";

import React, { useEffect, useState } from "react";
import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { AnimatePresence, motion } from "framer-motion";
import { Check, Calendar, Flag, GripVertical, Inbox, MoreVertical, Sparkles, Trash2 } from "lucide-react";
import type { TaskBucket, TaskItem } from "@/lib/types";
import { PRIORITY_META } from "@/lib/types";
import { formatShortDate, getOffsetDateKey, getTodayKey, isOverdueDate } from "@/lib/dates";

interface TaskCardProps {
  task: TaskItem;
  onToggleComplete: (id: string) => void;
  onEdit: (task: TaskItem) => void;
  onDelete: (id: string) => void;
  onMoveTask?: (id: string, bucket: TaskBucket, dueDate: string | null) => void;
  isOverlay?: boolean;
  showDateBadge?: boolean;
}

export function TaskCard({
  task,
  onToggleComplete,
  onEdit,
  onDelete,
  onMoveTask,
  isOverlay = false,
  showDateBadge = false,
}: TaskCardProps) {
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    if (!menuOpen) return;
    const onOutside = (e: MouseEvent) => {
      if (!(e.target as HTMLElement).closest(`[data-task-menu="${task.id}"]`)) {
        setMenuOpen(false);
      }
    };
    window.addEventListener("mousedown", onOutside);
    return () => window.removeEventListener("mousedown", onOutside);
  }, [menuOpen, task.id]);

  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({
    id: task.id,
    data: {
      type: "task",
      task,
    },
    disabled: isOverlay || menuOpen,
  });

  const style: React.CSSProperties = isOverlay
    ? {}
    : {
        transform: CSS.Transform.toString(transform),
        transition,
      };

  const priorityMeta = PRIORITY_META[task.priority] ?? PRIORITY_META[4];
  const overdue = task.bucket === "DATE" && isOverdueDate(task.dueDate) && !task.completed;
  const todayKey = getTodayKey();
  const tomorrowKey = getOffsetDateKey(1);
  const dayAfterKey = getOffsetDateKey(2);

  return (
    <div
      ref={isOverlay ? undefined : setNodeRef}
      style={style}
      className={`group relative rounded-[10px] border transition-colors duration-150 select-none ${
        isOverlay
          ? "bg-[#2e2e2e] border-[#525252] shadow-[0_18px_40px_rgba(0,0,0,0.55)] rotate-[1.8deg] scale-[1.03] cursor-grabbing z-50"
          : isDragging
            ? "opacity-30 bg-[#262626] border-dashed border-[#dc4c3e]/60"
            : "bg-[#262626] hover:bg-[#2c2c2c] border-[#353535] hover:border-[#464646]"
      }`}
    >
      <div
        className="flex items-start gap-2 px-2.5 py-2.5"
        onClick={(e) => {
          if (isOverlay) return;
          if ((e.target as HTMLElement).closest("button")) return;
          onEdit(task);
        }}
      >
        {/* Dedicated touch-safe drag handle so drag never fights swipe/scroll */}
        {!isOverlay && (
          <button
            type="button"
            data-drag-handle="true"
            aria-label="Drag task"
            {...attributes}
            {...listeners}
            className="mt-[2px] -ml-1 flex h-5 w-4 shrink-0 items-center justify-center rounded text-[#5c5c5c] hover:text-[#bcbcbc] active:text-white touch-none cursor-grab active:cursor-grabbing"
          >
            <GripVertical className="h-3.5 w-3.5" />
          </button>
        )}

        {/* Todoist-style circular priority checkbox */}
        <motion.button
          type="button"
          aria-label={task.completed ? "Mark incomplete" : "Mark complete"}
          whileTap={{ scale: 0.82 }}
          onClick={(e) => {
            e.stopPropagation();
            onToggleComplete(task.id);
          }}
          className="mt-[2px] relative flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-full border transition-all duration-150 cursor-pointer"
          style={{
            borderColor: task.completed ? "#25b84c" : priorityMeta.border,
            backgroundColor: task.completed ? "#25b84c" : "transparent",
          }}
        >
          <Check
            className={`h-[11px] w-[11px] stroke-[2.8] transition-all duration-150 ${
              task.completed
                ? "opacity-100 scale-100 text-white"
                : "opacity-0 scale-75 group-hover/check:opacity-100 hover:opacity-100 text-[#9a9a9a]"
            }`}
          />
        </motion.button>

        {/* Content */}
        <div className="min-w-0 flex-1">
          <p
            className={`text-[13.5px] leading-[1.4] break-words transition-all duration-150 ${
              task.completed ? "line-through text-[#707070]" : "text-[#ececec]"
            }`}
          >
            {task.title}
          </p>

          {task.description && (
            <p className="mt-0.5 text-[12px] leading-[1.35] text-[#8a8a8a] line-clamp-2 break-words">
              {task.description}
            </p>
          )}

          {/* Metadata row */}
          <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] text-[#8c8c8c]">
            {showDateBadge && task.bucket === "DATE" && task.dueDate && (
              <span
                className={`inline-flex items-center gap-1 ${
                  overdue ? "text-[#ff7066]" : "text-[#25b84c]"
                }`}
              >
                <Calendar className="h-3 w-3" />
                {formatShortDate(task.dueDate)}
              </span>
            )}

            <span className="inline-flex items-center gap-1 text-[#828282]">
              <Inbox className="h-3 w-3" />
              {task.label || "Inbox"}
            </span>

            {task.priority < 4 && (
              <span
                className="inline-flex items-center gap-0.5 rounded px-1 py-[1px] font-medium"
                style={{
                  color: priorityMeta.color,
                  backgroundColor: priorityMeta.bg,
                }}
              >
                <Flag className="h-2.5 w-2.5" />
                {priorityMeta.short}
              </span>
            )}
          </div>
        </div>

        {/* 3-dot quick move / delete menu */}
        {!isOverlay && (
          <div className="relative shrink-0" data-task-menu={task.id}>
            <button
              type="button"
              aria-label="Task actions"
              onClick={(e) => {
                e.stopPropagation();
                setMenuOpen((o) => !o);
              }}
              className={`p-1 -mr-1 -mt-0.5 rounded-md text-[#828282] hover:text-white hover:bg-[#383838] transition-all duration-150 cursor-pointer ${
                menuOpen ? "opacity-100 bg-[#383838] text-white" : "opacity-80 md:opacity-0 md:group-hover:opacity-100"
              }`}
            >
              <MoreVertical className="h-3.5 w-3.5" />
            </button>

            <AnimatePresence>
              {menuOpen && (
                <motion.div
                  initial={{ opacity: 0, scale: 0.95, y: -4 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.95, y: -4 }}
                  transition={{ duration: 0.1 }}
                  onClick={(e) => e.stopPropagation()}
                  className="absolute right-0 top-7 z-50 w-48 rounded-xl border border-[#3d3d3d] bg-[#252525] p-1 shadow-[0_14px_32px_rgba(0,0,0,0.6)]"
                >
                  {onMoveTask && (
                    <>
                      <p className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-[#727272]">
                        Move to
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          setMenuOpen(false);
                          onMoveTask(task.id, "WEEKLY", null);
                        }}
                        className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-[12.5px] text-[#e4e4e4] hover:bg-[#333] cursor-pointer"
                      >
                        <Sparkles className="h-3.5 w-3.5 text-[#b5a3ff]" />
                        <span>Weekly</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setMenuOpen(false);
                          onMoveTask(task.id, "DATE", todayKey);
                        }}
                        className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-[12.5px] text-[#e4e4e4] hover:bg-[#333] cursor-pointer"
                      >
                        <Calendar className="h-3.5 w-3.5 text-[#25b84c]" />
                        <span>Today</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setMenuOpen(false);
                          onMoveTask(task.id, "DATE", tomorrowKey);
                        }}
                        className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-[12.5px] text-[#e4e4e4] hover:bg-[#333] cursor-pointer"
                      >
                        <Calendar className="h-3.5 w-3.5 text-[#ffaa33]" />
                        <span>Tomorrow</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setMenuOpen(false);
                          onMoveTask(task.id, "DATE", dayAfterKey);
                        }}
                        className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-[12.5px] text-[#e4e4e4] hover:bg-[#333] cursor-pointer"
                      >
                        <Calendar className="h-3.5 w-3.5 text-[#8c8c8c]" />
                        <span>{formatShortDate(dayAfterKey)}</span>
                      </button>
                      <div className="my-1 border-t border-[#343434]" />
                    </>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      onDelete(task.id);
                    }}
                    className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-[12.5px] text-[#ff7066] hover:bg-[#dc4c3e]/15 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>Delete</span>
                  </button>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        )}
      </div>
    </div>
  );
}
