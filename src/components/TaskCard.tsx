"use client";

import React from "react";
import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { motion } from "framer-motion";
import { Check, Calendar, Flag, Inbox, Trash2 } from "lucide-react";
import type { TaskItem } from "@/lib/types";
import { PRIORITY_META } from "@/lib/types";
import { formatShortDate, isOverdueDate } from "@/lib/dates";

interface TaskCardProps {
  task: TaskItem;
  onToggleComplete: (id: string) => void;
  onEdit: (task: TaskItem) => void;
  onDelete: (id: string) => void;
  isOverlay?: boolean;
  showDateBadge?: boolean;
}

export function TaskCard({
  task,
  onToggleComplete,
  onEdit,
  onDelete,
  isOverlay = false,
  showDateBadge = false,
}: TaskCardProps) {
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
    disabled: isOverlay,
  });

  const style: React.CSSProperties = isOverlay
    ? {}
    : {
        transform: CSS.Transform.toString(transform),
        transition,
      };

  const priorityMeta = PRIORITY_META[task.priority] ?? PRIORITY_META[4];
  const overdue = task.bucket === "DATE" && isOverdueDate(task.dueDate) && !task.completed;

  return (
    <div
      ref={isOverlay ? undefined : setNodeRef}
      style={style}
      {...(isOverlay ? {} : attributes)}
      {...(isOverlay ? {} : listeners)}
      className={`group relative rounded-[10px] border transition-colors duration-150 select-none ${
        isOverlay
          ? "bg-[#2e2e2e] border-[#525252] shadow-[0_18px_40px_rgba(0,0,0,0.55)] rotate-[1.8deg] scale-[1.03] cursor-grabbing z-50"
          : isDragging
            ? "opacity-30 bg-[#262626] border-dashed border-[#dc4c3e]/60"
            : "bg-[#262626] hover:bg-[#2c2c2c] border-[#353535] hover:border-[#464646] cursor-grab active:cursor-grabbing"
      }`}
    >
      <div
        className="flex items-start gap-2.5 px-3 py-2.5"
        onClick={(e) => {
          if (isOverlay) return;
          // Avoid opening modal on drag end
          if ((e.target as HTMLElement).closest("button")) return;
          onEdit(task);
        }}
      >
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

        {/* Hover delete action */}
        {!isOverlay && (
          <button
            type="button"
            aria-label="Delete task"
            onClick={(e) => {
              e.stopPropagation();
              onDelete(task.id);
            }}
            className="opacity-0 group-hover:opacity-100 p-1 -mr-1 -mt-0.5 rounded-md text-[#787878] hover:text-[#ff7066] hover:bg-[#383838] transition-all duration-150 cursor-pointer"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        )}
      </div>
    </div>
  );
}
