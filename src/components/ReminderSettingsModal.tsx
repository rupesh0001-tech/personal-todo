"use client";

import React, { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Bell, Plus, Settings2, Volume2, X } from "lucide-react";
import type { ReminderSettings, ReminderSound } from "@/lib/reminders";
import { formatMinutes, timeInputToMinutes } from "@/lib/reminders";

interface ReminderSettingsModalProps {
  open: boolean;
  settings: ReminderSettings;
  onClose: () => void;
  onUpdate: (next: ReminderSettings) => void;
}

const SOUND_OPTIONS: ReminderSound[] = ["Chime", "Ping", "Bell", "Silent"];
const SNOOZE_OPTIONS: Array<5 | 10 | 15 | 30> = [5, 10, 15, 30];

export function ReminderSettingsModal({
  open,
  settings,
  onClose,
  onUpdate,
}: ReminderSettingsModalProps) {
  const [newTime, setNewTime] = useState("09:00");

  const addDefaultTime = () => {
    const mins = timeInputToMinutes(newTime);
    if (mins === null) return;
    const nextTimes = Array.from(
      new Set([...settings.defaultNotifyMinutes, mins])
    ).sort((a, b) => a - b);
    onUpdate({ ...settings, defaultNotifyMinutes: nextTimes });
  };

  const removeDefaultTime = (mins: number) => {
    const nextTimes = settings.defaultNotifyMinutes.filter((m) => m !== mins);
    onUpdate({ ...settings, defaultNotifyMinutes: nextTimes });
  };

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center px-4">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.14 }}
            onClick={onClose}
            className="fixed inset-0 bg-black/55 backdrop-blur-[2px]"
          />

          <motion.div
            initial={{ opacity: 0, y: 8, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 6, scale: 0.97 }}
            transition={{ duration: 0.16, ease: "easeOut" }}
            className="relative z-10 w-full max-w-[460px] rounded-2xl border border-[#3d3d3d] bg-[#252525] shadow-[0_24px_60px_rgba(0,0,0,0.6)] overflow-hidden"
          >
            <div className="flex items-center justify-between border-b border-[#343434] px-4 py-3">
              <div className="flex items-center gap-2">
                <Settings2 className="h-4 w-4 text-[#B4C0FC]" />
                <h2 className="text-[15px] font-semibold text-white">
                  Reminder Defaults & Settings
                </h2>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="rounded-md p-1 text-[#8a8a8a] hover:bg-[#353535] hover:text-white cursor-pointer"
                aria-label="Close settings"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="p-4 space-y-4">
              {/* Default daily notification times */}
              <div className="space-y-2">
                <div className="flex items-center gap-1.5 text-[12.5px] font-medium text-[#e4e4e4]">
                  <Bell className="h-3.5 w-3.5 text-[#2EC2EF]" />
                  <span>Default notification times</span>
                </div>
                <p className="text-[11.5px] text-[#8a8a8a]">
                  Used by every reminder with &ldquo;Include default daily times&rdquo; enabled.
                </p>
                <div className="flex flex-wrap items-center gap-1.5">
                  {settings.defaultNotifyMinutes.map((m) => (
                    <span
                      key={m}
                      className="inline-flex items-center gap-1 rounded-md bg-[#B4C0FC]/20 border border-[#B4C0FC]/35 px-2.5 py-1 text-[12px] font-medium text-[#B4C0FC]"
                    >
                      {formatMinutes(m)}
                      <button
                        type="button"
                        onClick={() => removeDefaultTime(m)}
                        className="hover:text-white cursor-pointer"
                        aria-label={`Remove ${formatMinutes(m)}`}
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </span>
                  ))}
                  <div className="flex items-center gap-1 rounded-md border border-[#3d3d3d] bg-[#202020] px-2 py-1">
                    <input
                      type="time"
                      value={newTime}
                      onChange={(e) => setNewTime(e.target.value)}
                      className="bg-transparent text-[12px] text-[#e6e6e6] outline-none [color-scheme:dark] cursor-pointer"
                    />
                    <button
                      type="button"
                      onClick={addDefaultTime}
                      className="inline-flex items-center gap-0.5 text-[11.5px] font-medium text-[#2EC2EF] hover:text-white cursor-pointer"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Add
                    </button>
                  </div>
                </div>
              </div>

              {/* Sound */}
              <div className="space-y-2 border-t border-[#323232] pt-3.5">
                <div className="flex items-center gap-1.5 text-[12.5px] font-medium text-[#e4e4e4]">
                  <Volume2 className="h-3.5 w-3.5 text-[#CFF3E7]" />
                  <span>Reminder sound</span>
                </div>
                <div className="grid grid-cols-4 gap-1.5">
                  {SOUND_OPTIONS.map((sound) => {
                    const active = settings.reminderSound === sound;
                    return (
                      <button
                        key={sound}
                        type="button"
                        onClick={() => onUpdate({ ...settings, reminderSound: sound })}
                        className={`rounded-lg border py-1.5 text-[12px] font-medium transition-colors cursor-pointer ${
                          active
                            ? "border-[#2F6FEB] bg-[#2F6FEB]/20 text-white"
                            : "border-[#383838] bg-[#202020] text-[#9a9a9a] hover:text-white"
                        }`}
                      >
                        {sound}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Default Snooze */}
              <div className="space-y-2 border-t border-[#323232] pt-3.5">
                <span className="text-[12.5px] font-medium text-[#e4e4e4]">
                  Default snooze
                </span>
                <div className="grid grid-cols-4 gap-1.5">
                  {SNOOZE_OPTIONS.map((mins) => {
                    const active = settings.defaultSnoozeMinutes === mins;
                    return (
                      <button
                        key={mins}
                        type="button"
                        onClick={() =>
                          onUpdate({ ...settings, defaultSnoozeMinutes: mins })
                        }
                        className={`rounded-lg border py-1.5 text-[12px] font-medium transition-colors cursor-pointer ${
                          active
                            ? "border-[#2F6FEB] bg-[#2F6FEB]/20 text-white"
                            : "border-[#383838] bg-[#202020] text-[#9a9a9a] hover:text-white"
                        }`}
                      >
                        {mins} min
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Morning Unlock Summary */}
              <label className="flex items-center justify-between border-t border-[#323232] pt-3.5 cursor-pointer">
                <div>
                  <p className="text-[12.5px] font-medium text-[#e4e4e4]">
                    Daily morning summary
                  </p>
                  <p className="text-[11px] text-[#8a8a8a]">
                    First ping after 6:00 AM summarizes active reminders
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={settings.morningUnlockNotify}
                  onChange={(e) =>
                    onUpdate({ ...settings, morningUnlockNotify: e.target.checked })
                  }
                  className="h-4 w-4 accent-[#2F6FEB] cursor-pointer"
                />
              </label>
            </div>

            <div className="flex justify-end border-t border-[#343434] bg-[#202020] px-4 py-3">
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg bg-[#2F6FEB] px-4 py-1.5 text-[13px] font-medium text-white hover:bg-[#3d7bf0] transition-colors cursor-pointer"
              >
                Done
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
