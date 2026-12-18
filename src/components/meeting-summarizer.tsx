"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  type SummarizeApiResponse,
  validateTranscriptInput,
} from "@/lib/contracts";
import {
  createMeetingRecord,
  loadMeetingHistory,
  MAX_HISTORY_ITEMS,
  type MeetingRecord,
  saveMeetingHistory,
  toStoredTask,
} from "@/lib/meeting-storage";
import type { SampleTranscript } from "@/lib/sample-transcripts";
import { MeetingHistory } from "./meeting-history";
import { SummaryResults } from "./summary-results";
import type { TaskPatch } from "./task-list";
import { TranscriptEditor } from "./transcript-editor";

export function MeetingSummarizer() {
  const [transcript, setTranscript] = useState("");
  const [validationError, setValidationError] = useState<string | null>(null);
  const [serverError, setServerError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  const [history, setHistory] = useState<MeetingRecord[]>([]);
  const [activeRecordId, setActiveRecordId] = useState<string | null>(null);
  const [isStorageHydrated, setIsStorageHydrated] = useState(false);

  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);

  useEffect(() => {
    const stored = loadMeetingHistory();
    setHistory(stored);
    if (stored[0]) {
      setActiveRecordId(stored[0].id);
      setTranscript(stored[0].transcript);
    }
    setIsStorageHydrated(true);
  }, []);

  useEffect(() => {
    if (!isStorageHydrated) {
      return;
    }
    saveMeetingHistory(history);
  }, [history, isStorageHydrated]);

  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
    };
  }, []);

  const activeRecord = useMemo(
    () => history.find((item) => item.id === activeRecordId) ?? null,
    [history, activeRecordId],
  );

  const updateActiveRecord = useCallback(
    (updater: (record: MeetingRecord) => MeetingRecord) => {
      if (!activeRecordId) {
        return;
      }

      const nowIso = new Date().toISOString();
      setHistory((prev) =>
        prev.map((item) =>
          item.id === activeRecordId
            ? { ...updater(item), updatedAt: nowIso }
            : item,
        ),
      );
    },
    [activeRecordId],
  );

  const handleTranscriptChange = useCallback(
    (nextValue: string) => {
      setTranscript(nextValue);

      if (validationError && validateTranscriptInput(nextValue) === null) {
        setValidationError(null);
      }
    },
    [validationError],
  );

  const handleSelectSample = useCallback((sample: SampleTranscript) => {
    setTranscript(sample.transcript);
    setActiveRecordId(null);
    setValidationError(null);
    setServerError(null);
  }, []);

  const handleClearEditor = useCallback(() => {
    setTranscript("");
    setActiveRecordId(null);
    setValidationError(null);
    setServerError(null);
    textareaRef.current?.focus();
  }, []);

  const handleCancel = useCallback(() => {
    abortControllerRef.current?.abort();
    abortControllerRef.current = null;
    setIsLoading(false);
  }, []);

  const handleSelectHistoryRecord = useCallback((record: MeetingRecord) => {
    setActiveRecordId(record.id);
    setTranscript(record.transcript);
    setValidationError(null);
    setServerError(null);
  }, []);

  const handleDeleteHistoryRecord = useCallback(
    (recordId: string) => {
      setHistory((prev) => prev.filter((item) => item.id !== recordId));
      if (activeRecordId === recordId) {
        setActiveRecordId(null);
      }
    },
    [activeRecordId],
  );

  const handleClearHistory = useCallback(() => {
    setHistory([]);
    setActiveRecordId(null);
  }, []);

  const handleToggleTask = useCallback(
    (taskId: string) => {
      updateActiveRecord((record) => ({
        ...record,
        tasks: record.tasks.map((task) =>
          task.id === taskId ? { ...task, completed: !task.completed } : task,
        ),
      }));
    },
    [updateActiveRecord],
  );

  const handleDeleteTask = useCallback(
    (taskId: string) => {
      updateActiveRecord((record) => ({
        ...record,
        tasks: record.tasks.filter((task) => task.id !== taskId),
      }));
    },
    [updateActiveRecord],
  );

  const handleUpdateTask = useCallback(
    (taskId: string, patch: TaskPatch) => {
      updateActiveRecord((record) => ({
        ...record,
        tasks: record.tasks.map((task) =>
          task.id === taskId
            ? {
                ...task,
                description: patch.description,
                assignee: patch.assignee,
                deadline: patch.deadline,
              }
            : task,
        ),
      }));
    },
    [updateActiveRecord],
  );

  const handleAddTask = useCallback(
    (draft: TaskPatch) => {
      updateActiveRecord((record) => ({
        ...record,
        tasks: [
          ...record.tasks,
          toStoredTask({
            description: draft.description,
            assignee: draft.assignee,
            deadline: draft.deadline,
          }),
        ],
      }));
    },
    [updateActiveRecord],
  );

  const handleClearCompleted = useCallback(() => {
    updateActiveRecord((record) => ({
      ...record,
      tasks: record.tasks.filter((task) => !task.completed),
    }));
  }, [updateActiveRecord]);

  const submitTranscript = useCallback(async () => {
    const clientValidationMessage = validateTranscriptInput(transcript);
    if (clientValidationMessage) {
      setValidationError(clientValidationMessage);
      textareaRef.current?.focus();
      return;
    }

    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;

    setValidationError(null);
    setServerError(null);
    setIsLoading(true);

    try {
      const response = await fetch("/api/summarize", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ transcript }),
        signal: controller.signal,
      });

      let payload: SummarizeApiResponse | null = null;
      try {
        payload = (await response.json()) as SummarizeApiResponse;
      } catch {
        payload = null;
      }

      if (!response.ok || !payload || !payload.ok) {
        const message =
          payload && !payload.ok
            ? payload.error.message
            : `Сервер вернул ошибку (HTTP ${response.status}). Попробуйте повторить запрос.`;

        setServerError(message);
        return;
      }

      const newRecord = createMeetingRecord({
        transcript,
        result: payload.data,
        meta: payload.meta,
      });

      setHistory((prev) => [newRecord, ...prev].slice(0, MAX_HISTORY_ITEMS));
      setActiveRecordId(newRecord.id);
    } catch (error) {
      if (controller.signal.aborted) {
        return;
      }

      const isOffline =
        typeof navigator !== "undefined" && navigator.onLine === false;

      setServerError(
        isOffline
          ? "Отсутствует подключение к интернету. Проверьте сеть и повторите запрос."
          : error instanceof Error && error.name === "AbortError"
            ? "Запрос был прерван. Вы можете повторить отправку."
            : "Не удалось связаться с сервером. Проверьте соединение и попробуйте повторить запрос.",
      );
    } finally {
      if (abortControllerRef.current === controller) {
        abortControllerRef.current = null;
        setIsLoading(false);
      }
    }
  }, [transcript]);

  return (
    <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
      <div className="lg:col-span-6">
        <TranscriptEditor
          transcript={transcript}
          validationError={validationError}
          isLoading={isLoading}
          textareaRef={textareaRef}
          onChange={handleTranscriptChange}
          onSelectSample={handleSelectSample}
          onClear={handleClearEditor}
          onSubmit={submitTranscript}
          onCancel={handleCancel}
        />

        <MeetingHistory
          records={history}
          activeRecordId={activeRecordId}
          disabled={isLoading}
          onSelectRecord={handleSelectHistoryRecord}
          onDeleteRecord={handleDeleteHistoryRecord}
          onClearHistory={handleClearHistory}
          onStartNew={handleClearEditor}
        />
      </div>

      <div className="lg:sticky lg:top-6 lg:col-span-6">
        <SummaryResults
          record={activeRecord}
          isLoading={isLoading}
          errorMessage={serverError}
          onRetry={submitTranscript}
          onToggleTask={handleToggleTask}
          onDeleteTask={handleDeleteTask}
          onUpdateTask={handleUpdateTask}
          onAddTask={handleAddTask}
          onClearCompleted={handleClearCompleted}
        />
      </div>
    </div>
  );
}
