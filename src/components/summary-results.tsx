"use client";

import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ClipboardCopy,
  FileDown,
  FileText,
  ListChecks,
  Loader2,
  RotateCcw,
} from "lucide-react";
import { useEffect, useState } from "react";
import type { LlmProviderName } from "@/lib/contracts";
import { formatSummaryAsMarkdown } from "@/lib/markdown";
import type { MeetingRecord } from "@/lib/meeting-storage";
import { downloadMeetingPdf } from "@/lib/pdf-export";
import { TaskList, type TaskPatch } from "./task-list";

export interface SummaryResultsProps {
  record: MeetingRecord | null;
  isLoading: boolean;
  errorMessage: string | null;
  onRetry: () => void;
  onToggleTask: (taskId: string) => void;
  onDeleteTask: (taskId: string) => void;
  onUpdateTask: (taskId: string, patch: TaskPatch) => void;
  onAddTask: (draft: TaskPatch) => void;
  onClearCompleted: () => void;
}

const PROVIDER_LABELS: Record<LlmProviderName, string> = {
  openai: "OpenAI",
  anthropic: "Anthropic",
  deepseek: "DeepSeek",
  gemini: "Gemini",
};

function pluralizeTasks(count: number): string {
  const mod10 = count % 10;
  const mod100 = count % 100;

  if (mod10 === 1 && mod100 !== 11) {
    return `${count} задача`;
  }
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) {
    return `${count} задачи`;
  }
  return `${count} задач`;
}

export function SummaryResults({
  record,
  isLoading,
  errorMessage,
  onRetry,
  onToggleTask,
  onDeleteTask,
  onUpdateTask,
  onAddTask,
  onClearCompleted,
}: SummaryResultsProps) {
  const [copied, setCopied] = useState(false);
  const [pdfStatus, setPdfStatus] = useState<"idle" | "exporting" | "done" | "error">("idle");
  const [elapsedSeconds, setElapsedSeconds] = useState(0);

  useEffect(() => {
    if (!isLoading) {
      setElapsedSeconds(0);
      return;
    }

    const started = Date.now();
    const intervalId = window.setInterval(() => {
      setElapsedSeconds(Math.floor((Date.now() - started) / 1000));
    }, 500);

    return () => {
      window.clearInterval(intervalId);
    };
  }, [isLoading]);

  useEffect(() => {
    setCopied(false);
    setPdfStatus("idle");
  }, [record?.id]);

  const handleCopyMarkdown = async () => {
    if (!record || !navigator.clipboard) {
      return;
    }

    try {
      await navigator.clipboard.writeText(
        formatSummaryAsMarkdown({
          summary: record.summary,
          tasks: record.tasks,
        }),
      );
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard write may be blocked in restricted iframe contexts
    }
  };

  const handleDownloadPdf = async () => {
    if (!record || pdfStatus === "exporting") {
      return;
    }

    setPdfStatus("exporting");
    try {
      await downloadMeetingPdf(record);
      setPdfStatus("done");
      window.setTimeout(() => {
        setPdfStatus((current) => (current === "done" ? "idle" : current));
      }, 2200);
    } catch {
      setPdfStatus("error");
      window.setTimeout(() => {
        setPdfStatus((current) => (current === "error" ? "idle" : current));
      }, 3000);
    }
  };

  if (isLoading) {
    return (
      <div
        role="status"
        aria-live="polite"
        aria-busy="true"
        className="rounded-2xl border border-[#E5E4DF] bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03),0_10px_28px_-14px_rgba(15,23,42,0.07)] sm:p-6"
      >
        <div className="flex items-center justify-between gap-3 border-b border-[#EFECE6] pb-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#18181B] text-white">
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            </div>
            <div>
              <p className="text-[15px] font-semibold text-[#161615]">
                Анализируем текст встречи…
              </p>
              <p className="text-xs text-[#6E6D68]">
                Выделяем главные договоренности, ответственных и сроки
              </p>
            </div>
          </div>

          <span className="rounded-full bg-[#F3F2EE] px-2.5 py-1 font-[family-name:var(--font-mono)] text-xs text-[#575652] tabular-nums">
            {elapsedSeconds} с
          </span>
        </div>

        <div className="mt-5 space-y-6" aria-hidden="true">
          <div className="space-y-2.5">
            <div className="h-4 w-36 rounded bg-[#ECEBE6] animate-soft-pulse" />
            <div className="h-3.5 w-full rounded bg-[#F2F1EC] animate-soft-pulse" />
            <div className="h-3.5 w-11/12 rounded bg-[#F2F1EC] animate-soft-pulse" />
            <div className="h-3.5 w-3/4 rounded bg-[#F2F1EC] animate-soft-pulse" />
          </div>

          <div className="border-t border-[#EFECE6] pt-5 space-y-3">
            <div className="h-4 w-24 rounded bg-[#ECEBE6] animate-soft-pulse" />
            <div className="rounded-xl border border-[#F0EFEA] bg-[#FAF9F7] p-3.5 space-y-2">
              <div className="h-3.5 w-4/5 rounded bg-[#ECEBE6] animate-soft-pulse" />
              <div className="h-3 w-28 rounded bg-[#F2F1EC] animate-soft-pulse" />
            </div>
            <div className="rounded-xl border border-[#F0EFEA] bg-[#FAF9F7] p-3.5 space-y-2">
              <div className="h-3.5 w-2/3 rounded bg-[#ECEBE6] animate-soft-pulse" />
              <div className="h-3 w-36 rounded bg-[#F2F1EC] animate-soft-pulse" />
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (errorMessage) {
    return (
      <div
        role="alert"
        className="rounded-2xl border border-[#FECACA] bg-[#FFF8F8] p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] sm:p-6"
      >
        <div className="flex items-start gap-3.5">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#FEE2E2] text-[#DC2626]">
            <AlertTriangle className="h-5 w-5" aria-hidden="true" />
          </div>

          <div className="min-w-0 flex-1">
            <h2 className="text-[15px] font-semibold text-[#7F1D1D]">
              Не удалось обработать текст встречи
            </h2>
            <p className="mt-1.5 text-[14px] leading-relaxed text-[#991B1B]">
              {errorMessage}
            </p>
            <p className="mt-2 text-xs text-[#B91C1C]/80">
              Введенный текст сохранен — вы можете сразу повторить отправку.
            </p>

            <div className="mt-4">
              <button
                type="button"
                onClick={onRetry}
                className="inline-flex items-center gap-2 rounded-xl bg-[#18181B] px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-[#27272A] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#18181B]"
              >
                <RotateCcw className="h-4 w-4" aria-hidden="true" />
                Повторить запрос
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (!record) {
    return (
      <div className="rounded-2xl border border-dashed border-[#D8D6CF] bg-white/70 p-6 sm:p-8">
        <div className="mx-auto max-w-md text-center">
          <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-2xl border border-[#E5E4DF] bg-white text-[#18181B] shadow-2xs">
            <FileText className="h-5 w-5" aria-hidden="true" />
          </div>
          <h2 className="mt-4 text-[15px] font-semibold text-[#161615]">
            Здесь появятся итоги встречи
          </h2>
          <p className="mt-1.5 text-[13.5px] leading-relaxed text-[#6E6D68]">
            Вставьте расшифровку разговора слева и нажмите{" "}
            <span className="font-medium text-[#161615]">
              «Сформировать резюме»
            </span>
            , либо выберите один из готовых примеров.
          </p>

          <div className="mt-6 grid grid-cols-1 gap-2.5 text-left sm:grid-cols-2">
            <div className="rounded-xl border border-[#EAE9E4] bg-white p-3.5">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#161615]">
                <FileText
                  className="h-3.5 w-3.5 text-[#575652]"
                  aria-hidden="true"
                />
                Резюме и PDF-отчет
              </div>
              <p className="mt-1 text-xs leading-relaxed text-[#787671]">
                Краткая выжимка решений и выгрузка в красивый PDF-документ.
              </p>
            </div>

            <div className="rounded-xl border border-[#EAE9E4] bg-white p-3.5">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#161615]">
                <ListChecks
                  className="h-3.5 w-3.5 text-[#575652]"
                  aria-hidden="true"
                />
                Интерактивный Todo-лист
              </div>
              <p className="mt-1 text-xs leading-relaxed text-[#787671]">
                Отмечайте выполненные задачи, редактируйте и возвращайтесь к
                истории встреч.
              </p>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const { meta } = record;

  return (
    <div className="rounded-2xl border border-[#E5E4DF] bg-white shadow-[0_1px_2px_rgba(15,23,42,0.03),0_10px_28px_-14px_rgba(15,23,42,0.07)]">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EFECE6] px-5 py-3.5 sm:px-6">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#575652]">
            <CheckCircle2
              className="h-3.5 w-3.5 text-[#15803D]"
              aria-hidden="true"
            />
            Сохранено
          </span>
          <span className="rounded-md bg-[#F3F2EE] px-2 py-0.5 font-[family-name:var(--font-mono)] text-[11px] text-[#6E6D68]">
            {PROVIDER_LABELS[meta.provider]} · {meta.model} ·{" "}
            {(meta.durationMs / 1000).toFixed(1)} с
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleCopyMarkdown}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5E4DF] bg-white px-2.5 py-1.5 text-xs font-medium text-[#3F3E3B] transition-colors hover:bg-[#F5F4F0] hover:text-[#161615] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#18181B]"
          >
            {copied ? (
              <>
                <Check
                  className="h-3.5 w-3.5 text-[#15803D]"
                  aria-hidden="true"
                />
                <span className="text-[#15803D]">Скопировано</span>
              </>
            ) : (
              <>
                <ClipboardCopy className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Markdown</span>
              </>
            )}
          </button>

          <button
            type="button"
            disabled={pdfStatus === "exporting"}
            onClick={handleDownloadPdf}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#18181B] px-3 py-1.5 text-xs font-medium text-white shadow-2xs transition-colors hover:bg-[#27272A] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#18181B] disabled:opacity-60"
          >
            {pdfStatus === "exporting" ? (
              <>
                <Loader2
                  className="h-3.5 w-3.5 animate-spin"
                  aria-hidden="true"
                />
                <span>Готовим PDF…</span>
              </>
            ) : pdfStatus === "done" ? (
              <>
                <Check
                  className="h-3.5 w-3.5 text-[#4ADE80]"
                  aria-hidden="true"
                />
                <span>PDF скачан</span>
              </>
            ) : pdfStatus === "error" ? (
              <>
                <AlertTriangle
                  className="h-3.5 w-3.5 text-[#FCA5A5]"
                  aria-hidden="true"
                />
                <span>Ошибка выгрузки</span>
              </>
            ) : (
              <>
                <FileDown className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Скачать PDF</span>
              </>
            )}
          </button>
        </div>
      </div>

      <div className="divide-y divide-[#EFECE6]">
        <section
          aria-labelledby="result-summary-heading"
          className="p-5 sm:p-6"
        >
          <div className="flex items-center gap-2">
            <div className="flex h-6 w-6 items-center justify-center rounded-md bg-[#F3F2EE] text-[#18181B]">
              <FileText className="h-3.5 w-3.5" aria-hidden="true" />
            </div>
            <h2
              id="result-summary-heading"
              className="text-[15px] font-semibold tracking-[-0.01em] text-[#161615]"
            >
              Резюме встречи
            </h2>
          </div>

          <p className="mt-3 whitespace-pre-line text-[15px] leading-[1.68] text-[#272725]">
            {record.summary}
          </p>
        </section>

        <section aria-labelledby="result-tasks-heading" className="p-5 sm:p-6">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <div className="flex h-6 w-6 items-center justify-center rounded-md bg-[#F3F2EE] text-[#18181B]">
                <ListChecks className="h-3.5 w-3.5" aria-hidden="true" />
              </div>
              <h2
                id="result-tasks-heading"
                className="text-[15px] font-semibold tracking-[-0.01em] text-[#161615]"
              >
                Задачи
              </h2>
            </div>

            {record.tasks.length > 0 && (
              <span className="rounded-full bg-[#F3F2EE] px-2.5 py-0.5 text-xs font-medium text-[#575652]">
                {pluralizeTasks(record.tasks.length)}
              </span>
            )}
          </div>

          <TaskList
            key={record.id}
            tasks={record.tasks}
            hadInitialTasks={record.hadInitialTasks}
            onToggleTask={onToggleTask}
            onDeleteTask={onDeleteTask}
            onUpdateTask={onUpdateTask}
            onAddTask={onAddTask}
            onClearCompleted={onClearCompleted}
          />
        </section>
      </div>
    </div>
  );
}
