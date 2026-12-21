"use client";

import React, { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Calendar, Flag, Inbox, Sparkles, Trash2, X } from "lucide-react";
import type { TaskBucket, TaskItem, TaskPriority } from "@/lib/types";
import { PRIORITY_META, TASK_LABELS } from "@/lib/types";
import { getOffsetDateKey, getTodayKey } from "@/lib/dates";

interface TaskModalProps {
  open: boolean;
  mode: "create" | "edit";
  initialTask?: TaskItem | null;
  defaultBucket?: TaskBucket;
  defaultDueDate?: string | null;
  onClose: () => void;
  onSave: (data: {
    id?: string;
    title: string;
    description: string;
    bucket: TaskBucket;
    dueDate: string | null;
    priority: TaskPriority;
    label: string;
  }) => void;
  onDelete?: (id: string) => void;
}

export function TaskModal({
  open,
  mode,
  initialTask,
  defaultBucket = "DATE",
  defaultDueDate = getTodayKey(),
  onClose,
  onSave,
  onDelete,
}: TaskModalProps) {
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [bucket, setBucket] = useState<TaskBucket>(defaultBucket);
  const [dueDate, setDueDate] = useState<string>(defaultDueDate ?? getTodayKey());
  const [priority, setPriority] = useState<TaskPriority>(4);
  const [label, setLabel] = useState<string>("Inbox");
  const titleRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    if (mode === "edit" && initialTask) {
      setTitle(initialTask.title);
      setDescription(initialTask.description);
      setBucket(initialTask.bucket);
      setDueDate(initialTask.dueDate ?? getTodayKey());
      setPriority(initialTask.priority);
      setLabel(initialTask.label || "Inbox");
    } else {
      setTitle("");
      setDescription("");
      setBucket(defaultBucket);
      setDueDate(defaultDueDate ?? getTodayKey());
      setPriority(4);
      setLabel("Inbox");
    }
    const raf = requestAnimationFrame(() => titleRef.current?.focus());
    return () => cancelAnimationFrame(raf);
  }, [open, mode, initialTask, defaultBucket, defaultDueDate]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = title.trim();
    if (!trimmed) return;
    onSave({
      id: mode === "edit" ? initialTask?.id : undefined,
      title: trimmed,
      description: description.trim(),
      bucket,
      dueDate: bucket === "WEEKLY" ? null : dueDate,
      priority,
      label,
    });
    onClose();
  };

  const todayKey = getTodayKey();
  const tomorrowKey = getOffsetDateKey(1);

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50 flex items-start justify-center pt-[6vh] sm:pt-[12vh] px-4">
          {/* Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.14 }}
            onClick={onClose}
            className="fixed inset-0 bg-black/55 backdrop-blur-[2px]"
          />

          {/* Dialog */}
          <motion.form
            initial={{ opacity: 0, y: -12, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -8, scale: 0.97 }}
            transition={{ duration: 0.16, ease: "easeOut" }}
            onSubmit={handleSubmit}
            className="relative z-10 w-full max-w-[520px] rounded-2xl border border-[#3d3d3d] bg-[#252525] shadow-[0_24px_60px_rgba(0,0,0,0.6)] overflow-hidden"
          >
            <div className="p-4 pb-3">
              <div className="flex items-start justify-between gap-2">
                <input
                  ref={titleRef}
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Task name"
                  className="w-full bg-transparent text-[17px] font-semibold text-white placeholder-[#6f6f6f] outline-none"
                />
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close"
                  className="rounded-md p-1 text-[#8a8a8a] hover:bg-[#353535] hover:text-white transition-colors cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <textarea
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                rows={2}
                placeholder="Description (optional)"
                className="mt-1.5 w-full resize-none bg-transparent text-[13px] text-[#c7c7c7] placeholder-[#686868] outline-none"
              />

              {/* Schedule Pills */}
              <div className="mt-3 flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setBucket("WEEKLY")}
                  className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-[12px] transition-colors cursor-pointer ${
                    bucket === "WEEKLY"
                      ? "border-[#7c5cff]/60 bg-[#7c5cff]/18 text-[#c4b5ff]"
                      : "border-[#3c3c3c] bg-[#2c2c2c] text-[#b4b4b4] hover:bg-[#343434]"
                  }`}
                >
                  <Sparkles className="h-3 w-3" />
                  Weekly
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setBucket("DATE");
                    setDueDate(todayKey);
                  }}
                  className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-[12px] transition-colors cursor-pointer ${
                    bucket === "DATE" && dueDate === todayKey
                      ? "border-[#25b84c]/60 bg-[#25b84c]/18 text-[#4cd471]"
                      : "border-[#3c3c3c] bg-[#2c2c2c] text-[#b4b4b4] hover:bg-[#343434]"
                  }`}
                >
                  <Calendar className="h-3 w-3" />
                  Today
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setBucket("DATE");
                    setDueDate(tomorrowKey);
                  }}
                  className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-[12px] transition-colors cursor-pointer ${
                    bucket === "DATE" && dueDate === tomorrowKey
                      ? "border-[#eb8909]/60 bg-[#eb8909]/18 text-[#ffaa33]"
                      : "border-[#3c3c3c] bg-[#2c2c2c] text-[#b4b4b4] hover:bg-[#343434]"
                  }`}
                >
                  <Calendar className="h-3 w-3" />
                  Tomorrow
                </button>

                <input
                  type="date"
                  value={bucket === "DATE" ? dueDate : ""}
                  onChange={(e) => {
                    if (e.target.value) {
                      setBucket("DATE");
                      setDueDate(e.target.value);
                    }
                  }}
                  className="rounded-md border border-[#3c3c3c] bg-[#2c2c2c] px-2 py-1 text-[12px] text-[#d4d4d4] outline-none [color-scheme:dark] cursor-pointer"
                />
              </div>

              {/* Priority & Label */}
              <div className="mt-2.5 flex flex-wrap items-center gap-2">
                <div className="flex items-center gap-1">
                  {([1, 2, 3, 4] as TaskPriority[]).map((p) => {
                    const meta = PRIORITY_META[p];
                    const active = priority === p;
                    return (
                      <button
                        key={p}
                        type="button"
                        onClick={() => setPriority(p)}
                        className="inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11.5px] font-medium transition-colors cursor-pointer"
                        style={{
                          borderColor: active ? meta.border : "#3a3a3a",
                          backgroundColor: active ? meta.bg : "transparent",
                          color: active ? meta.color : "#8c8c8c",
                        }}
                      >
                        <Flag className="h-3 w-3" />
                        {meta.short}
                      </button>
                    );
                  })}
                </div>

                <div className="ml-auto flex items-center gap-1.5 rounded-md border border-[#3c3c3c] bg-[#2c2c2c] px-2 py-1 text-[12px] text-[#c8c8c8]">
                  <Inbox className="h-3.5 w-3.5 text-[#8c8c8c]" />
                  <select
                    value={label}
                    onChange={(e) => setLabel(e.target.value)}
                    className="bg-transparent text-[12px] outline-none cursor-pointer"
                  >
                    {TASK_LABELS.map((l) => (
                      <option key={l} value={l} className="bg-[#252525]">
                        {l}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>

            {/* Footer */}
            <div className="flex items-center justify-between border-t border-[#343434] bg-[#202020] px-4 py-3">
              <div>
                {mode === "edit" && initialTask && onDelete && (
                  <button
                    type="button"
                    onClick={() => {
                      onDelete(initialTask.id);
                      onClose();
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[12.5px] font-medium text-[#ff7066] hover:bg-[#dc4c3e]/15 transition-colors cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Delete
                  </button>
                )}
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-lg bg-[#333333] px-3.5 py-1.5 text-[13px] font-medium text-[#e0e0e0] hover:bg-[#3f3f3f] transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={!title.trim()}
                  className="rounded-lg bg-[#dc4c3e] px-4 py-1.5 text-[13px] font-medium text-white hover:bg-[#e5594c] disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
                >
                  {mode === "edit" ? "Save changes" : "Add task"}
                </button>
              </div>
            </div>
          </motion.form>
        </div>
      )}
    </AnimatePresence>
  );
}
