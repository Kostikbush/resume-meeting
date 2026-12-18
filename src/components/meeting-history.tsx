"use client";

import { CheckCircle2, Clock, FilePlus2, History, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import type { MeetingRecord } from "@/lib/meeting-storage";

export interface MeetingHistoryProps {
  records: readonly MeetingRecord[];
  activeRecordId: string | null;
  disabled?: boolean;
  onSelectRecord: (record: MeetingRecord) => void;
  onDeleteRecord: (recordId: string) => void;
  onClearHistory: () => void;
  onStartNew: () => void;
}

function formatRecordDate(isoString: string): string {
  try {
    const date = new Date(isoString);
    if (Number.isNaN(date.getTime())) {
      return "";
    }
    return new Intl.DateTimeFormat("ru-RU", {
      day: "numeric",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
    }).format(date);
  } catch {
    return "";
  }
}

export function MeetingHistory({
  records,
  activeRecordId,
  disabled = false,
  onSelectRecord,
  onDeleteRecord,
  onClearHistory,
  onStartNew,
}: MeetingHistoryProps) {
  const [confirmClearAll, setConfirmClearAll] = useState(false);

  useEffect(() => {
    if (!confirmClearAll) {
      return;
    }
    const timer = window.setTimeout(() => setConfirmClearAll(false), 3500);
    return () => window.clearTimeout(timer);
  }, [confirmClearAll]);

  if (records.length === 0) {
    return null;
  }

  return (
    <section
      aria-labelledby="history-section-title"
      className="mt-6 rounded-2xl border border-[#E5E4DF] bg-white shadow-[0_1px_2px_rgba(15,23,42,0.03),0_10px_28px_-14px_rgba(15,23,42,0.06)]"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EFECE6] px-5 py-3.5 sm:px-6">
        <div className="flex items-center gap-2">
          <History className="h-4 w-4 text-[#575652]" aria-hidden="true" />
          <h2
            id="history-section-title"
            className="text-[14px] font-semibold tracking-[-0.01em] text-[#161615]"
          >
            История встреч
          </h2>
          <span className="rounded-full bg-[#F3F2EE] px-2 py-0.5 font-[family-name:var(--font-mono)] text-[11px] font-medium text-[#575652]">
            {records.length}
          </span>
        </div>

        <div className="flex items-center gap-2">
          {activeRecordId && (
            <button
              type="button"
              disabled={disabled}
              onClick={onStartNew}
              className="inline-flex items-center gap-1 rounded-lg border border-[#E5E4DF] bg-[#FAF9F7] px-2.5 py-1 text-xs font-medium text-[#161615] transition-colors hover:bg-[#EFECE6] disabled:opacity-40"
            >
              <FilePlus2 className="h-3.5 w-3.5" aria-hidden="true" />
              Новая встреча
            </button>
          )}

          {confirmClearAll ? (
            <button
              type="button"
              disabled={disabled}
              onClick={() => {
                setConfirmClearAll(false);
                onClearHistory();
              }}
              className="rounded-lg bg-[#FEE2E2] px-2.5 py-1 text-xs font-semibold text-[#B91C1C] transition-colors hover:bg-[#FECACA] disabled:opacity-40"
            >
              Точно очистить?
            </button>
          ) : (
            <button
              type="button"
              disabled={disabled}
              onClick={() => setConfirmClearAll(true)}
              className="rounded-lg px-2 py-1 text-xs font-medium text-[#787671] transition-colors hover:bg-[#F3F2EE] hover:text-[#DC2626] disabled:opacity-40"
            >
              Очистить всё
            </button>
          )}
        </div>
      </div>

      <ul className="max-h-[320px] divide-y divide-[#F2F1EC] overflow-y-auto">
        {records.map((item) => {
          const isActive = item.id === activeRecordId;
          const totalTasks = item.tasks.length;
          const doneTasks = item.tasks.filter((t) => t.completed).length;
          const allDone = totalTasks > 0 && doneTasks === totalTasks;

          return (
            <li
              key={item.id}
              className={`group flex items-center justify-between gap-2 px-5 py-3 transition-colors sm:px-6 ${
                isActive ? "bg-[#F6F5F1]" : "hover:bg-[#FAF9F7]"
              }`}
            >
              <button
                type="button"
                disabled={disabled}
                onClick={() => onSelectRecord(item)}
                aria-current={isActive ? "true" : undefined}
                className="min-w-0 flex-1 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#18181B] disabled:opacity-50"
              >
                <div className="flex items-center gap-2">
                  {isActive && (
                    <span
                      aria-hidden="true"
                      className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#18181B]"
                    />
                  )}
                  <p className="truncate text-[13.5px] font-medium text-[#161615]">
                    {item.title}
                  </p>
                </div>

                <div className="mt-1 flex flex-wrap items-center gap-2 text-[11.5px] text-[#787671]">
                  <span className="inline-flex items-center gap-1">
                    <Clock className="h-3 w-3" aria-hidden="true" />
                    {formatRecordDate(item.createdAt)}
                  </span>

                  <span aria-hidden="true" className="text-[#D4D3CD]">
                    ·
                  </span>

                  {totalTasks === 0 ? (
                    <span>Без задач</span>
                  ) : allDone ? (
                    <span className="inline-flex items-center gap-1 font-medium text-[#15803D]">
                      <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                      {doneTasks}/{totalTasks} выполнено
                    </span>
                  ) : (
                    <span>
                      Задачи: {doneTasks}/{totalTasks}
                    </span>
                  )}
                </div>
              </button>

              <button
                type="button"
                disabled={disabled}
                onClick={() => onDeleteRecord(item.id)}
                aria-label={`Удалить встречу «${item.title}» из истории`}
                title="Удалить из истории"
                className="shrink-0 rounded-lg p-1.5 text-[#87857F] opacity-75 transition-all hover:bg-[#FEE2E2] hover:text-[#DC2626] group-hover:opacity-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#18181B] disabled:opacity-40"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
