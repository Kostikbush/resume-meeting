import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { PDFDocument } from "pdf-lib";
import { describe, expect, it } from "vitest";
import type { MeetingRecord } from "@/lib/meeting-storage";
import {
  buildPdfFilename,
  generateMeetingPdfBytes,
  type PdfFontBytes,
} from "@/lib/pdf-export";

const TEST_FONTS: PdfFontBytes = {
  regular: readFileSync(
    resolve(process.cwd(), "public/fonts/Roboto-Regular.ttf"),
  ),
  medium: readFileSync(
    resolve(process.cwd(), "public/fonts/Roboto-Medium.ttf"),
  ),
};

function makeSampleRecord(overrides: Partial<MeetingRecord> = {}): MeetingRecord {
  return {
    id: "rec-1",
    title: "Команда планирует выпустить первую версию личного кабинета в пятницу",
    transcript: "Исходная расшифровка встречи",
    summary:
      "Команда планирует выпустить первую версию личного кабинета в пятницу. В рамках подготовки к релизу распределены задачи по верстке, тестированию и настройке мониторинга.",
    hadInitialTasks: true,
    tasks: [
      {
        id: "t-1",
        description: "Подготовить финальный макет экрана тарифов",
        assignee: "Аня",
        deadline: null,
        completed: true,
        createdAt: "2026-12-18T12:00:00.000Z",
      },
      {
        id: "t-2",
        description: "Проверить форму оплаты на мобильных устройствах 🚀",
        assignee: "Борис",
        deadline: null,
        completed: false,
        createdAt: "2026-12-18T12:01:00.000Z",
      },
      {
        id: "t-3",
        description: "Настроить мониторинг ошибок в Sentry",
        assignee: "Денис",
        deadline: "среда вечер",
        completed: true,
        createdAt: "2026-12-18T12:02:00.000Z",
      },
      {
        id: "t-4",
        description: "Обновить инструкцию для службы поддержки",
        assignee: null,
        deadline: null,
        completed: false,
        createdAt: "2026-12-18T12:03:00.000Z",
      },
    ],
    meta: {
      provider: "gemini",
      model: "gemini-3.1-flash-lite",
      durationMs: 1020,
    },
    createdAt: "2026-12-18T13:00:00.000Z",
    updatedAt: "2026-12-18T13:05:00.000Z",
    ...overrides,
  };
}

describe("generateMeetingPdfBytes", () => {
  it("generates a valid vector PDF with Cyrillic text, mixed task completion states, and emoji resilience", async () => {
    const record = makeSampleRecord();
    const bytes = await generateMeetingPdfBytes(record, {
      fonts: TEST_FONTS,
      exportedAt: new Date("2026-12-18T13:15:00.000Z"),
    });

    expect(bytes.byteLength).toBeGreaterThan(2_000);
    const header = new TextDecoder().decode(bytes.slice(0, 5));
    expect(header).toBe("%PDF-");

    const loaded = await PDFDocument.load(bytes);
    expect(loaded.getPageCount()).toBe(1);
    expect(loaded.getTitle()).toContain("Команда планирует выпустить");
  });

  it("paginates automatically across multiple A4 pages when there are many tasks", async () => {
    const manyTasks = Array.from({ length: 24 }, (_, idx) => ({
      id: `task-${idx}`,
      description: `Задача номер ${idx + 1}: подготовить и согласовать техническую документацию модуля интеграции`,
      assignee: idx % 2 === 0 ? "Марина" : null,
      deadline: idx % 3 === 0 ? "до пятницы 18:00" : null,
      completed: idx % 2 === 0,
      createdAt: "2026-12-18T12:00:00.000Z",
    }));

    const bytes = await generateMeetingPdfBytes(
      makeSampleRecord({ tasks: manyTasks }),
      { fonts: TEST_FONTS },
    );

    const loaded = await PDFDocument.load(bytes);
    expect(loaded.getPageCount()).toBeGreaterThanOrEqual(2);
  });

  it("handles empty tasks meeting cleanly and formats deterministic filenames", async () => {
    const bytes = await generateMeetingPdfBytes(
      makeSampleRecord({ tasks: [], hadInitialTasks: false }),
      { fonts: TEST_FONTS },
    );

    const loaded = await PDFDocument.load(bytes);
    expect(loaded.getPageCount()).toBe(1);

    const name = buildPdfFilename(new Date(2026, 11, 18, 16, 15));
    expect(name).toBe("meeting-tasks-2026-12-18-1615.pdf");
  });
});
