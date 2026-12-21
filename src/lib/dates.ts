import { addDays, format, isToday, isTomorrow, parseISO, isBefore, startOfDay } from "date-fns";

export function getTodayKey(): string {
  return format(new Date(), "yyyy-MM-dd");
}

export function getDateKey(date: Date): string {
  return format(date, "yyyy-MM-dd");
}

export function getOffsetDateKey(days: number, baseDate: Date = new Date()): string {
  return format(addDays(baseDate, days), "yyyy-MM-dd");
}

export function formatColumnHeader(dateKey: string): {
  title: string;
  subtitle: string;
  isToday: boolean;
  isTomorrow: boolean;
} {
  const date = parseISO(dateKey);
  if (isToday(date)) {
    return {
      title: `${format(date, "d MMM")} · Today`,
      subtitle: format(date, "EEEE"),
      isToday: true,
      isTomorrow: false,
    };
  }
  if (isTomorrow(date)) {
    return {
      title: `${format(date, "d MMM")} · Tomorrow`,
      subtitle: format(date, "EEEE"),
      isToday: false,
      isTomorrow: true,
    };
  }
  return {
    title: `${format(date, "d MMM")} · ${format(date, "EEEE")}`,
    subtitle: format(date, "yyyy"),
    isToday: false,
    isTomorrow: false,
  };
}

export function formatShortDate(dateKey: string): string {
  const date = parseISO(dateKey);
  if (isToday(date)) return "Today";
  if (isTomorrow(date)) return "Tomorrow";
  return format(date, "d MMM");
}

export function isOverdueDate(dateKey: string | null): boolean {
  if (!dateKey) return false;
  const date = startOfDay(parseISO(dateKey));
  return isBefore(date, startOfDay(new Date()));
}

export function getUpcomingDateKeys(count: number, startOffset = 0): string[] {
  const base = new Date();
  return Array.from({ length: count }, (_, idx) => getOffsetDateKey(startOffset + idx, base));
}

export function getColumnIdForTask(bucket: string, dueDate: string | null): string {
  if (bucket === "WEEKLY") return "WEEKLY";
  return dueDate ? `DATE:${dueDate}` : `DATE:${getTodayKey()}`;
}

export function parseColumnId(columnId: string): { bucket: "WEEKLY" | "DATE"; dueDate: string | null } {
  if (columnId === "WEEKLY") {
    return { bucket: "WEEKLY", dueDate: null };
  }
  if (columnId.startsWith("DATE:")) {
    return { bucket: "DATE", dueDate: columnId.slice(5) };
  }
  return { bucket: "DATE", dueDate: getTodayKey() };
}
