import { z } from "zod";
import {
  LlmProviderNameSchema,
  type MeetingSummary,
  type SummarizeMeta,
  type TaskItem,
} from "./contracts";
import { normalizeOptionalField } from "./llm/sanitize";

export const STORAGE_KEY = "meeting-summary:history:v1";
export const MAX_HISTORY_ITEMS = 30;

export const StoredTaskItemSchema = z.object({
  id: z.string().min(1),
  description: z.string().min(1),
  assignee: z.string().min(1).nullable(),
  deadline: z.string().min(1).nullable(),
  completed: z.boolean(),
  createdAt: z.string(),
});

export type StoredTaskItem = z.infer<typeof StoredTaskItemSchema>;

export const MeetingRecordSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  transcript: z.string().min(1),
  summary: z.string().min(1),
  tasks: z.array(StoredTaskItemSchema),
  hadInitialTasks: z.boolean(),
  meta: z.object({
    provider: LlmProviderNameSchema,
    model: z.string().min(1),
    durationMs: z.number().nonnegative(),
  }),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export type MeetingRecord = z.infer<typeof MeetingRecordSchema>;

const StoredHistorySchema = z.array(MeetingRecordSchema);

export function createEntityId(): string {
  if (
    typeof crypto !== "undefined" &&
    typeof crypto.randomUUID === "function"
  ) {
    return crypto.randomUUID();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 9)}`;
}

export function deriveMeetingTitle(summary: string): string {
  const firstSentence =
    summary
      .replace(/\s+/g, " ")
      .trim()
      .split(/(?<=[.!?])\s+/)[0] ?? summary.trim();

  const cleaned = firstSentence.replace(/[.!?]+$/, "").trim();
  if (cleaned.length <= 68) {
    return cleaned || "Разбор встречи";
  }

  return `${cleaned.slice(0, 65).trimEnd()}…`;
}

export function toStoredTask(
  task: TaskItem,
  nowIso: string = new Date().toISOString(),
): StoredTaskItem {
  return {
    id: createEntityId(),
    description: task.description.trim(),
    assignee: normalizeOptionalField(task.assignee),
    deadline: normalizeOptionalField(task.deadline),
    completed: false,
    createdAt: nowIso,
  };
}

export function createMeetingRecord(params: {
  transcript: string;
  result: MeetingSummary;
  meta: SummarizeMeta;
  now?: Date;
}): MeetingRecord {
  const nowIso = (params.now ?? new Date()).toISOString();

  return {
    id: createEntityId(),
    title: deriveMeetingTitle(params.result.summary),
    transcript: params.transcript,
    summary: params.result.summary,
    tasks: params.result.tasks.map((task) => toStoredTask(task, nowIso)),
    hadInitialTasks: params.result.tasks.length > 0,
    meta: params.meta,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
}

export function loadMeetingHistory(
  storage: Pick<Storage, "getItem"> | null = typeof window !== "undefined"
    ? window.localStorage
    : null,
): MeetingRecord[] {
  if (!storage) {
    return [];
  }

  try {
    const raw = storage.getItem(STORAGE_KEY);
    if (!raw) {
      return [];
    }

    const parsedJson: unknown = JSON.parse(raw);
    const validated = StoredHistorySchema.safeParse(parsedJson);
    if (!validated.success) {
      return [];
    }

    return validated.data.slice(0, MAX_HISTORY_ITEMS);
  } catch {
    return [];
  }
}

export function saveMeetingHistory(
  records: readonly MeetingRecord[],
  storage: Pick<Storage, "setItem" | "removeItem"> | null =
    typeof window !== "undefined" ? window.localStorage : null,
): void {
  if (!storage) {
    return;
  }

  try {
    const bounded = records.slice(0, MAX_HISTORY_ITEMS);
    if (bounded.length === 0) {
      storage.removeItem(STORAGE_KEY);
      return;
    }

    storage.setItem(STORAGE_KEY, JSON.stringify(bounded));
  } catch {
    // Ignore storage quota or private browsing errors gracefully
  }
}
