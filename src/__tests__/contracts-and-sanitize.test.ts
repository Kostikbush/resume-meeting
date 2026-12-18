import { describe, expect, it } from "vitest";
import {
  EMPTY_TRANSCRIPT_MESSAGE,
  MAX_TRANSCRIPT_LENGTH,
  SummarizeRequestSchema,
  TOO_LONG_TRANSCRIPT_MESSAGE,
  validateTranscriptInput,
} from "@/lib/contracts";
import { AppError } from "@/lib/errors";
import {
  extractJsonPayload,
  normalizeOptionalField,
  sanitizeMeetingSummary,
} from "@/lib/llm/sanitize";
import { formatSummaryAsMarkdown } from "@/lib/markdown";
import {
  createMeetingRecord,
  deriveMeetingTitle,
  loadMeetingHistory,
  STORAGE_KEY,
  saveMeetingHistory,
} from "@/lib/meeting-storage";

describe("validateTranscriptInput & SummarizeRequestSchema", () => {
  it("rejects empty string and whitespace-only input", () => {
    expect(validateTranscriptInput("")).toBe(EMPTY_TRANSCRIPT_MESSAGE);
    expect(validateTranscriptInput("   \n\t  ")).toBe(EMPTY_TRANSCRIPT_MESSAGE);

    expect(SummarizeRequestSchema.safeParse({ transcript: "   " }).success).toBe(
      false,
    );
  });

  it("accepts non-empty transcript within character limit", () => {
    const text = "Договорились выпустить первую версию в пятницу.";
    expect(validateTranscriptInput(text)).toBeNull();

    const parsed = SummarizeRequestSchema.safeParse({ transcript: text });
    expect(parsed.success).toBe(true);
  });

  it("rejects transcripts exceeding MAX_TRANSCRIPT_LENGTH", () => {
    const oversized = "а".repeat(MAX_TRANSCRIPT_LENGTH + 1);
    expect(validateTranscriptInput(oversized)).toBe(
      TOO_LONG_TRANSCRIPT_MESSAGE,
    );
  });
});

describe("normalizeOptionalField & sanitizeMeetingSummary", () => {
  it("converts placeholder non-values for assignee and deadline into null", () => {
    const placeholders = [
      "",
      "   ",
      "—",
      "-",
      "не указан",
      "Не указано",
      "не назначен",
      "не уточнили",
      "нет",
      "без срока",
      "N/A",
      "unknown",
      "null",
      "none",
      null,
      undefined,
    ];

    for (const placeholder of placeholders) {
      expect(normalizeOptionalField(placeholder)).toBeNull();
    }
  });

  it("preserves explicit assignees and deadlines", () => {
    expect(normalizeOptionalField("  Аня  ")).toBe("Аня");
    expect(normalizeOptionalField("до среды 18:00")).toBe("до среды 18:00");
  });

  it("cleans bullet prefixes, strips placeholder metadata, and deduplicates tasks", () => {
    const sanitized = sanitizeMeetingSummary({
      summary: "  Команда договорилась выпустить первую версию в пятницу. \n\n ",
      tasks: [
        {
          description: "- подготовить макет.",
          assignee: "Аня",
          deadline: "не уточнили",
        },
        {
          description: "подготовить макет",
          assignee: "Аня",
          deadline: null,
        },
        {
          description: "2) проверить форму",
          assignee: "Борис",
          deadline: "—",
        },
        {
          description: "   ",
          assignee: null,
          deadline: null,
        },
      ],
    });

    expect(sanitized).toEqual({
      summary: "Команда договорилась выпустить первую версию в пятницу.",
      tasks: [
        {
          description: "подготовить макет",
          assignee: "Аня",
          deadline: null,
        },
        {
          description: "проверить форму",
          assignee: "Борис",
          deadline: null,
        },
      ],
    });
  });

  it("preserves empty tasks array when no tasks were discussed", () => {
    const sanitized = sanitizeMeetingSummary({
      summary: "Обсудили метрики после релиза, новых задач не ставили.",
      tasks: [],
    });

    expect(sanitized.tasks).toEqual([]);
  });
});

describe("extractJsonPayload", () => {
  it("parses raw JSON and markdown-fenced JSON", () => {
    expect(extractJsonPayload('{"summary":"Ок","tasks":[]}')).toEqual({
      summary: "Ок",
      tasks: [],
    });

    const fenced = '```json\n{\n  "summary": "Итог",\n  "tasks": []\n}\n```';
    expect(extractJsonPayload(fenced)).toEqual({
      summary: "Итог",
      tasks: [],
    });
  });

  it("throws INVALID_MODEL_OUTPUT on unparseable text", () => {
    expect(() => extractJsonPayload("не JSON ответ")).toThrowError(AppError);
  });
});

describe("formatSummaryAsMarkdown", () => {
  it("formats summary with tasks and explicit notice when tasks are empty", () => {
    const withTasks = formatSummaryAsMarkdown({
      summary: "Команда договорилась выпустить первую версию в пятницу.",
      tasks: [
        { description: "подготовить макет", assignee: "Аня", deadline: null },
        {
          description: "настроить мониторинг",
          assignee: "Денис",
          deadline: "до среды",
        },
      ],
    });

    expect(withTasks).toContain("## Резюме встречи");
    expect(withTasks).toContain("- Аня — подготовить макет");
    expect(withTasks).toContain(
      "- Денис — настроить мониторинг (срок: до среды)",
    );

    const withoutTasks = formatSummaryAsMarkdown({
      summary: "Провели ретроспективу.",
      tasks: [],
    });

    expect(withoutTasks).toContain(
      "На встрече не обсуждали конкретные задачи.",
    );

    const withCompletionState = formatSummaryAsMarkdown({
      summary: "Итог.",
      tasks: [
        {
          id: "1",
          description: "подготовить макет",
          assignee: "Аня",
          deadline: null,
          completed: true,
          createdAt: "2026-12-18T12:00:00.000Z",
        },
        {
          id: "2",
          description: "проверить форму",
          assignee: "Борис",
          deadline: null,
          completed: false,
          createdAt: "2026-12-18T12:00:00.000Z",
        },
      ],
    });

    expect(withCompletionState).toContain("- [x] Аня — подготовить макет");
    expect(withCompletionState).toContain("- [ ] Борис — проверить форму");
  });
});

describe("meeting-storage localStorage helpers", () => {
  it("saves, loads, and safely handles corrupted localStorage payloads", () => {
    const record = createMeetingRecord({
      transcript: "Договорились выпустить релиз в пятницу. Аня подготовит макет.",
      result: {
        summary: "Команда договорилась выпустить релиз в пятницу.",
        tasks: [
          { description: "подготовить макет", assignee: "Аня", deadline: null },
        ],
      },
      meta: {
        provider: "gemini",
        model: "gemini-3.1-flash-lite",
        durationMs: 900,
      },
    });

    expect(deriveMeetingTitle(record.summary)).toBe(
      "Команда договорилась выпустить релиз в пятницу",
    );

    saveMeetingHistory([record]);
    const loaded = loadMeetingHistory();
    expect(loaded).toHaveLength(1);
    expect(loaded[0]?.tasks[0]?.completed).toBe(false);

    window.localStorage.setItem(STORAGE_KEY, "{broken-json");
    expect(loadMeetingHistory()).toEqual([]);
  });
});
