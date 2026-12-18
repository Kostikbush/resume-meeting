import { z } from "zod";

export const MAX_TRANSCRIPT_LENGTH = 40_000;

export const LlmProviderNameSchema = z.enum([
  "openai",
  "anthropic",
  "deepseek",
  "gemini",
]);

export type LlmProviderName = z.infer<typeof LlmProviderNameSchema>;

export const TaskItemSchema = z.object({
  description: z.string().min(1),
  assignee: z.string().min(1).nullable(),
  deadline: z.string().min(1).nullable(),
});

export type TaskItem = z.infer<typeof TaskItemSchema>;

export const MeetingSummarySchema = z.object({
  summary: z.string().min(1),
  tasks: z.array(TaskItemSchema),
});

export type MeetingSummary = z.infer<typeof MeetingSummarySchema>;

export const RawLlmSummarySchema = z.object({
  summary: z.string(),
  tasks: z.array(
    z.object({
      description: z.string(),
      assignee: z.string().nullable().optional(),
      deadline: z.string().nullable().optional(),
    }),
  ),
});

export type RawLlmSummary = z.infer<typeof RawLlmSummarySchema>;

export const EMPTY_TRANSCRIPT_MESSAGE =
  "Введите текст встречи — поле не может быть пустым или состоять только из пробелов.";

export const TOO_LONG_TRANSCRIPT_MESSAGE = `Текст встречи слишком длинный (максимум ${MAX_TRANSCRIPT_LENGTH.toLocaleString("ru-RU")} символов). Сократите текст или разделите его на части.`;

export function validateTranscriptInput(value: string): string | null {
  if (value.trim().length === 0) {
    return EMPTY_TRANSCRIPT_MESSAGE;
  }

  if (value.length > MAX_TRANSCRIPT_LENGTH) {
    return TOO_LONG_TRANSCRIPT_MESSAGE;
  }

  return null;
}

export const SummarizeRequestSchema = z.object({
  transcript: z
    .string({
      required_error: EMPTY_TRANSCRIPT_MESSAGE,
      invalid_type_error: "Поле transcript должно быть строкой.",
    })
    .refine((val) => val.trim().length > 0, {
      message: EMPTY_TRANSCRIPT_MESSAGE,
    })
    .refine((val) => val.length <= MAX_TRANSCRIPT_LENGTH, {
      message: TOO_LONG_TRANSCRIPT_MESSAGE,
    }),
});

export type SummarizeRequest = z.infer<typeof SummarizeRequestSchema>;

export type ApiErrorCode =
  | "VALIDATION_ERROR"
  | "PAYLOAD_TOO_LARGE"
  | "RATE_LIMITED"
  | "CONFIG_ERROR"
  | "UPSTREAM_TIMEOUT"
  | "UPSTREAM_ERROR"
  | "INVALID_MODEL_OUTPUT";

export interface SummarizeMeta {
  provider: LlmProviderName;
  model: string;
  durationMs: number;
}

export interface SummarizeSuccessResponse {
  ok: true;
  data: MeetingSummary;
  meta: SummarizeMeta;
}

export interface SummarizeErrorResponse {
  ok: false;
  error: {
    code: ApiErrorCode;
    message: string;
    retryable: boolean;
  };
}

export type SummarizeApiResponse =
  | SummarizeSuccessResponse
  | SummarizeErrorResponse;
