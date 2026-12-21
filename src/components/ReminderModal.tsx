"use client";

import React, { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Bell, CalendarClock, Clock, Plus, Trash2, X } from "lucide-react";
import type { ReminderItem } from "@/lib/reminders";
import { formatMinutes, timeInputToMinutes } from "@/lib/reminders";

interface ReminderModalProps {
  open: boolean;
  mode: "create" | "edit";
  initialReminder?: ReminderItem | null;
  defaultNotifyMinutes: number[];
  onClose: () => void;
  onSave: (data: {
    id?: string;
    title: string;
    description: string | null;
    deadline: string | null;
    notifyStartDate: string | null;
    useDefaultTimes: boolean;
    customNotifyMinutes: number[];
  }) => void;
  onTrash?: (id: string) => void;
}

function toLocalDatetimeInput(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function ReminderModal({
  open,
  mode,
  initialReminder,
  defaultNotifyMinutes,
  onClose,
  onSave,
  onTrash,
}: ReminderModalProps) {
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [deadlineInput, setDeadlineInput] = useState("");
  const [notifyStartDate, setNotifyStartDate] = useState("");
  const [useDefaultTimes, setUseDefaultTimes] = useState(true);
  const [customMinutes, setCustomMinutes] = useState<number[]>([]);
  const [newTimeInput, setNewTimeInput] = useState("10:00");
  const titleRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    if (mode === "edit" && initialReminder) {
      setTitle(initialReminder.title);
      setDescription(initialReminder.description ?? "");
      setDeadlineInput(toLocalDatetimeInput(initialReminder.deadline));
      setNotifyStartDate(initialReminder.notifyStartDate ?? "");
      setUseDefaultTimes(initialReminder.useDefaultTimes);
      setCustomMinutes([...initialReminder.customNotifyMinutes].sort((a, b) => a - b));
    } else {
      setTitle("");
      setDescription("");
      setDeadlineInput("");
      setNotifyStartDate("");
      setUseDefaultTimes(true);
      setCustomMinutes([]);
    }
    const raf = requestAnimationFrame(() => titleRef.current?.focus());
    return () => cancelAnimationFrame(raf);
  }, [open, mode, initialReminder]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  const addCustomTime = () => {
    const mins = timeInputToMinutes(newTimeInput);
    if (mins === null) return;
    setCustomMinutes((prev) =>
      Array.from(new Set([...prev, mins])).sort((a, b) => a - b)
    );
  };

  const removeCustomTime = (mins: number) => {
    setCustomMinutes((prev) => prev.filter((m) => m !== mins));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = title.trim();
    if (!trimmed) return;
    const deadlineIso = deadlineInput ? new Date(deadlineInput).toISOString() : null;
    onSave({
      id: mode === "edit" ? initialReminder?.id : undefined,
      title: trimmed,
      description: description.trim() ? description.trim() : null,
      deadline: deadlineIso,
      notifyStartDate: notifyStartDate || null,
      useDefaultTimes,
      customNotifyMinutes: customMinutes,
    });
    onClose();
  };

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50 flex items-start justify-center pt-[10vh] px-4">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.14 }}
            onClick={onClose}
            className="fixed inset-0 bg-black/55 backdrop-blur-[2px]"
          />

          <motion.form
            initial={{ opacity: 0, y: -12, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -8, scale: 0.97 }}
            transition={{ duration: 0.16, ease: "easeOut" }}
            onSubmit={handleSubmit}
            className="relative z-10 w-full max-w-[540px] rounded-2xl border border-[#3d3d3d] bg-[#252525] shadow-[0_24px_60px_rgba(0,0,0,0.6)] overflow-hidden"
          >
            <div className="p-4 space-y-3.5">
              <div className="flex items-start justify-between gap-2">
                <input
                  ref={titleRef}
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Reminder title"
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
                placeholder="Short note (optional)"
                className="w-full resize-none bg-transparent text-[13px] text-[#c7c7c7] placeholder-[#686868] outline-none"
              />

              {/* Deadline & Start Date */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                <label className="flex flex-col gap-1 rounded-xl border border-[#363636] bg-[#202020] px-3 py-2">
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#9a9a9a]">
                    <CalendarClock className="h-3.5 w-3.5 text-[#dc4c3e]" />
                    Deadline (optional)
                  </span>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="datetime-local"
                      value={deadlineInput}
                      onChange={(e) => setDeadlineInput(e.target.value)}
                      className="w-full bg-transparent text-[12.5px] text-[#e8e8e8] outline-none [color-scheme:dark] cursor-pointer"
                    />
                    {deadlineInput && (
                      <button
                        type="button"
                        onClick={() => setDeadlineInput("")}
                        className="text-[#7e7e7e] hover:text-white cursor-pointer"
                        aria-label="Clear deadline"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </label>

                <label className="flex flex-col gap-1 rounded-xl border border-[#363636] bg-[#202020] px-3 py-2">
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#9a9a9a]">
                    <Clock className="h-3.5 w-3.5 text-[#9a9a9a]" />
                    Start notifying from
                  </span>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="date"
                      value={notifyStartDate}
                      onChange={(e) => setNotifyStartDate(e.target.value)}
                      className="w-full bg-transparent text-[12.5px] text-[#e8e8e8] outline-none [color-scheme:dark] cursor-pointer"
                    />
                    {notifyStartDate && (
                      <button
                        type="button"
                        onClick={() => setNotifyStartDate("")}
                        className="text-[#7e7e7e] hover:text-white cursor-pointer"
                        aria-label="Clear start date"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </label>
              </div>

              {/* Notification times */}
              <div className="rounded-xl border border-[#363636] bg-[#202020] p-3 space-y-2.5">
                <label className="flex items-center justify-between cursor-pointer">
                  <span className="inline-flex items-center gap-1.5 text-[12.5px] font-medium text-[#e4e4e4]">
                    <Bell className="h-3.5 w-3.5 text-[#dc4c3e]" />
                    Include default daily times
                  </span>
                  <input
                    type="checkbox"
                    checked={useDefaultTimes}
                    onChange={(e) => setUseDefaultTimes(e.target.checked)}
                    className="h-4 w-4 accent-[#dc4c3e] cursor-pointer"
                  />
                </label>

                {useDefaultTimes && defaultNotifyMinutes.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {defaultNotifyMinutes.map((m) => (
                      <span
                        key={`def-${m}`}
                        className="inline-flex items-center rounded-md bg-[#323232] border border-[#424242] px-2 py-0.5 text-[11.5px] font-medium text-[#d4d4d4]"
                      >
                        {formatMinutes(m)} · Default
                      </span>
                    ))}
                  </div>
                )}

                <div className="border-t border-[#303030] pt-2.5 space-y-2">
                  <span className="text-[11px] font-medium text-[#929292]">
                    Custom daily times
                  </span>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {customMinutes.map((m) => (
                      <span
                        key={`cust-${m}`}
                        className="inline-flex items-center gap-1 rounded-md bg-[#323232] border border-[#464646] px-2 py-0.5 text-[11.5px] font-medium text-[#ececec]"
                      >
                        {formatMinutes(m)}
                        <button
                          type="button"
                          onClick={() => removeCustomTime(m)}
                          className="hover:text-white cursor-pointer"
                          aria-label={`Remove ${formatMinutes(m)}`}
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </span>
                    ))}
                    <div className="flex items-center gap-1 rounded-md border border-[#3c3c3c] bg-[#2a2a2a] px-2 py-0.5">
                      <input
                        type="time"
                        value={newTimeInput}
                        onChange={(e) => setNewTimeInput(e.target.value)}
                        className="bg-transparent text-[11.5px] text-[#e6e6e6] outline-none [color-scheme:dark] cursor-pointer"
                      />
                      <button
                        type="button"
                        onClick={addCustomTime}
                        className="inline-flex items-center gap-0.5 text-[11px] font-medium text-[#dc4c3e] hover:text-[#ff7066] cursor-pointer"
                      >
                        <Plus className="h-3 w-3" />
                        Add
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <div className="flex items-center justify-between border-t border-[#343434] bg-[#202020] px-4 py-3">
              <div>
                {mode === "edit" && initialReminder && onTrash && (
                  <button
                    type="button"
                    onClick={() => {
                      onTrash(initialReminder.id);
                      onClose();
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[12.5px] font-medium text-[#ff7066] hover:bg-[#E53935]/15 transition-colors cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Move to trash
                  </button>
                )}
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="inline-flex h-8 items-center justify-center rounded-lg bg-[#333333] px-3.5 text-[13px] font-medium text-[#e0e0e0] hover:bg-[#3f3f3f] transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={!title.trim()}
                  className="inline-flex h-8 items-center justify-center rounded-lg bg-[#dc4c3e] px-4 text-[13px] font-medium text-white hover:bg-[#e5594c] disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
                >
                  {mode === "edit" ? "Save reminder" : "Create reminder"}
                </button>
              </div>
            </div>
          </motion.form>
        </div>
      )}
    </AnimatePresence>
  );
}
