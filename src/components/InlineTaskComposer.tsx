"use client";

import React, { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Calendar, Flag, Inbox, Plus, SendHorizontal, X } from "lucide-react";
import type { TaskPriority } from "@/lib/types";
import { PRIORITY_META, TASK_LABELS } from "@/lib/types";

interface InlineTaskComposerProps {
  isOpen: boolean;
  onOpen: () => void;
  onClose: () => void;
  onSubmit: (data: {
    title: string;
    description: string;
    priority: TaskPriority;
    label: string;
  }) => void;
  targetLabel: string;
  isWeekly?: boolean;
  isToday?: boolean;
  buttonLabel?: string;
}

export function InlineTaskComposer({
  isOpen,
  onOpen,
  onClose,
  onSubmit,
  targetLabel,
  isWeekly = false,
  isToday = false,
  buttonLabel = "Add task",
}: InlineTaskComposerProps) {
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [priority, setPriority] = useState<TaskPriority>(4);
  const [label, setLabel] = useState<string>("Inbox");
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen) {
      const id = requestAnimationFrame(() => inputRef.current?.focus());
      return () => cancelAnimationFrame(id);
    }
  }, [isOpen]);

  const handleSubmit = (e?: React.FormEvent) => {
    e?.preventDefault();
    const trimmed = title.trim();
    if (!trimmed) {
      inputRef.current?.focus();
      return;
    }
    onSubmit({
      title: trimmed,
      description: description.trim(),
      priority,
      label,
    });
    setTitle("");
    setDescription("");
    setPriority(4);
    inputRef.current?.focus();
  };

  const cyclePriority = () => {
    setPriority((prev) => (prev === 1 ? 4 : ((prev - 1) as TaskPriority)));
  };

  const cycleLabel = () => {
    const idx = TASK_LABELS.indexOf(label as (typeof TASK_LABELS)[number]);
    const nextIdx = (idx + 1) % TASK_LABELS.length;
    setLabel(TASK_LABELS[nextIdx]);
  };

  const pMeta = PRIORITY_META[priority];

  return (
    <AnimatePresence mode="wait" initial={false}>
      {!isOpen ? (
        <motion.button
          key="trigger"
          type="button"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.12 }}
          onClick={onOpen}
          className="group flex w-full items-center gap-2 rounded-[10px] px-2 py-2 text-[13px] text-[#8d8d8d] hover:text-[#ececec] hover:bg-[#282828] transition-colors duration-150 cursor-pointer"
        >
          <span className="flex h-5 w-5 items-center justify-center rounded-full text-[#dc4c3e] group-hover:bg-[#dc4c3e] group-hover:text-white transition-colors duration-150">
            <Plus className="h-3.5 w-3.5 stroke-[2.5]" />
          </span>
          <span>{buttonLabel}</span>
        </motion.button>
      ) : (
        <motion.form
          key="composer"
          initial={{ opacity: 0, y: -4, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: -4, scale: 0.98 }}
          transition={{ duration: 0.15, ease: "easeOut" }}
          onSubmit={handleSubmit}
          className="rounded-[10px] border border-[#444] bg-[#262626] p-3 shadow-[0_8px_24px_rgba(0,0,0,0.35)]"
        >
          <input
            ref={inputRef}
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                e.preventDefault();
                onClose();
              }
            }}
            placeholder="Task name"
            className="w-full bg-transparent text-[13.5px] font-medium text-[#f0f0f0] placeholder-[#727272] outline-none"
          />
          <input
            type="text"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                e.preventDefault();
                onClose();
              }
            }}
            placeholder="Description"
            className="mt-1 w-full bg-transparent text-[12px] text-[#bdbdbd] placeholder-[#666] outline-none"
          />

          {/* Bottom pill bar — matches Todoist screenshot */}
          <div className="mt-3 flex items-center justify-between gap-2 pt-2 border-t border-[#343434]">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={cycleLabel}
                title="Click to cycle label"
                className="inline-flex items-center gap-1 rounded-md border border-[#3d3d3d] bg-[#2f2f2f] hover:bg-[#383838] px-2 py-1 text-[11px] text-[#b8b8b8] transition-colors cursor-pointer"
              >
                <Inbox className="h-3 w-3" />
                {label}
              </button>

              <span
                className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] ${
                  isWeekly
                    ? "border-[#7c5cff]/40 bg-[#7c5cff]/10 text-[#b5a3ff]"
                    : isToday
                      ? "border-[#25b84c]/40 bg-[#25b84c]/10 text-[#4cd471]"
                      : "border-[#3d3d3d] bg-[#2f2f2f] text-[#b8b8b8]"
                }`}
              >
                <Calendar className="h-3 w-3" />
                {targetLabel}
              </span>

              <button
                type="button"
                onClick={cyclePriority}
                title="Click to change priority"
                className="inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] transition-colors cursor-pointer"
                style={{
                  borderColor: priority < 4 ? pMeta.border : "#3d3d3d",
                  backgroundColor: priority < 4 ? pMeta.bg : "#2f2f2f",
                  color: priority < 4 ? pMeta.color : "#b8b8b8",
                }}
              >
                <Flag className="h-3 w-3" />
                {pMeta.short}
              </button>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                aria-label="Cancel"
                onClick={() => {
                  setTitle("");
                  setDescription("");
                  onClose();
                }}
                className="flex h-7 w-7 items-center justify-center rounded-md text-[#9a9a9a] hover:text-white hover:bg-[#383838] transition-colors cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
              <motion.button
                type="submit"
                aria-label="Add task"
                whileTap={{ scale: 0.92 }}
                disabled={!title.trim()}
                className="flex h-7 w-7 items-center justify-center rounded-md bg-[#dc4c3e] text-white hover:bg-[#e5594c] disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
              >
                <SendHorizontal className="h-3.5 w-3.5" />
              </motion.button>
            </div>
          </div>
        </motion.form>
      )}
    </AnimatePresence>
  );
}
