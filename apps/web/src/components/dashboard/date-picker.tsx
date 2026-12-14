"use client";

import { useMemo, useState } from "react";
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";

const WEEKDAYS = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"] as const;

function parseDateKey(key: string): Date {
  const [y, m, d] = key.split("-").map(Number);
  if (!y || !m || !d) return new Date();
  return new Date(y, m - 1, d, 12, 0, 0, 0);
}

function toDateKey(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function shiftDays(baseKey: string, delta: number): string {
  const d = parseDateKey(baseKey);
  d.setDate(d.getDate() + delta);
  return toDateKey(d);
}

function buildMonthGrid(year: number, month: number): { key: string; day: number; inMonth: boolean }[] {
  const first = new Date(year, month, 1, 12, 0, 0, 0);
  // Convert JS Sunday=0..Saturday=6 to Monday=0..Sunday=6
  const startOffset = (first.getDay() + 6) % 7;
  const cursor = new Date(year, month, 1 - startOffset, 12, 0, 0, 0);
  const cells: { key: string; day: number; inMonth: boolean }[] = [];
  for (let i = 0; i < 42; i++) {
    cells.push({
      key: toDateKey(cursor),
      day: cursor.getDate(),
      inMonth: cursor.getMonth() === month,
    });
    cursor.setDate(cursor.getDate() + 1);
  }
  return cells;
}

export function DatePickerPopover({
  value,
  today,
  highlightCustom,
  onSelect,
}: {
  value: string;
  today: string;
  highlightCustom?: boolean;
  onSelect: (dateKey: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const activeDate = useMemo(() => parseDateKey(value || today), [value, today]);
  const [viewYear, setViewYear] = useState(() => activeDate.getFullYear());
  const [viewMonth, setViewMonth] = useState(() => activeDate.getMonth());

  const handleOpenChange = (next: boolean) => {
    if (next) {
      const target = parseDateKey(value || today);
      setViewYear(target.getFullYear());
      setViewMonth(target.getMonth());
    }
    setOpen(next);
  };

  const monthLabel = useMemo(
    () =>
      new Date(viewYear, viewMonth, 1, 12).toLocaleDateString("en-GB", {
        month: "long",
        year: "numeric",
      }),
    [viewYear, viewMonth],
  );

  const cells = useMemo(() => buildMonthGrid(viewYear, viewMonth), [viewYear, viewMonth]);

  const quickDates = useMemo(() => {
    if (!today) return [];
    return [
      { label: "Yesterday", key: shiftDays(today, -1) },
      { label: "Today", key: today },
      { label: "Tomorrow", key: shiftDays(today, 1) },
      { label: "+7d", key: shiftDays(today, 7) },
    ];
  }, [today]);

  const stepMonth = (delta: number) => {
    const next = new Date(viewYear, viewMonth + delta, 1, 12);
    setViewYear(next.getFullYear());
    setViewMonth(next.getMonth());
  };

  const pick = (key: string) => {
    onSelect(key);
    setOpen(false);
  };

  const customLabel =
    highlightCustom && value
      ? parseDateKey(value).toLocaleDateString("en-GB", { day: "numeric", month: "short" })
      : null;

  return (
    <Popover open={open} onOpenChange={handleOpenChange}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label="Pick fixture date"
          aria-expanded={open}
          className={cn(
            "tool shrink-0 gap-1.5",
            highlightCustom && "border-live/40 bg-live/10 text-live",
          )}
        >
          <CalendarDays size={16} />
          {customLabel && <span className="text-xs font-semibold tabular-nums">{customLabel}</span>}
        </button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        sideOffset={8}
        className="w-[300px] rounded-2xl border border-border bg-card p-3.5 shadow-2xl shadow-black/50"
      >
        <div className="mb-3 flex items-center justify-between gap-2">
          <button
            type="button"
            aria-label="Previous month"
            onClick={() => stepMonth(-1)}
            className="flex size-8 items-center justify-center rounded-lg border border-border/70 bg-elevated/60 text-muted-foreground transition-colors hover:bg-elevated hover:text-foreground"
          >
            <ChevronLeft size={16} />
          </button>
          <span className="text-sm font-semibold tracking-tight text-foreground">{monthLabel}</span>
          <button
            type="button"
            aria-label="Next month"
            onClick={() => stepMonth(1)}
            className="flex size-8 items-center justify-center rounded-lg border border-border/70 bg-elevated/60 text-muted-foreground transition-colors hover:bg-elevated hover:text-foreground"
          >
            <ChevronRight size={16} />
          </button>
        </div>

        {quickDates.length > 0 && (
          <div className="mb-3 grid grid-cols-4 gap-1">
            {quickDates.map((q) => {
              const active = q.key === value;
              return (
                <button
                  key={q.label}
                  type="button"
                  onClick={() => pick(q.key)}
                  className={cn(
                    "rounded-lg px-2 py-1.5 text-[11px] font-medium transition-colors",
                    active
                      ? "bg-live/15 text-live ring-1 ring-live/35"
                      : "bg-elevated/60 text-muted-foreground hover:bg-elevated hover:text-foreground",
                  )}
                >
                  {q.label}
                </button>
              );
            })}
          </div>
        )}

        <div className="mb-1.5 grid grid-cols-7 text-center text-[11px] font-medium text-muted-foreground">
          {WEEKDAYS.map((w) => (
            <span key={w} className="py-1">
              {w}
            </span>
          ))}
        </div>

        <div className="grid grid-cols-7 gap-1">
          {cells.map((cell) => {
            const isSelected = cell.key === value;
            const isToday = cell.key === today;
            return (
              <button
                key={cell.key}
                type="button"
                onClick={() => pick(cell.key)}
                className={cn(
                  "flex h-9 w-full items-center justify-center rounded-lg text-xs tabular-nums transition-colors",
                  isSelected
                    ? "bg-live font-bold text-emerald-950 shadow-sm shadow-live/30"
                    : isToday
                      ? "bg-live/10 font-semibold text-live ring-1 ring-live/40 hover:bg-live/20"
                      : cell.inMonth
                        ? "text-foreground hover:bg-elevated"
                        : "text-muted-foreground/40 hover:bg-elevated/50 hover:text-muted-foreground",
                )}
              >
                {cell.day}
              </button>
            );
          })}
        </div>
      </PopoverContent>
    </Popover>
  );
}
