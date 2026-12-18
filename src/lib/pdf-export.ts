import fontkit from "@pdf-lib/fontkit";
import {
  PDFDocument,
  type PDFFont,
  type PDFPage,
  type RGB,
  rgb,
} from "pdf-lib";
import type { LlmProviderName } from "./contracts";
import type { MeetingRecord } from "./meeting-storage";

export interface PdfFontBytes {
  regular: Uint8Array | ArrayBuffer;
  medium: Uint8Array | ArrayBuffer;
}

export interface GeneratePdfOptions {
  fonts?: PdfFontBytes;
  exportedAt?: Date;
}

const PAGE_WIDTH = 595.28; // A4 width in points
const PAGE_HEIGHT = 841.89; // A4 height in points
const MARGIN_X = 46;
const TOP_MARGIN = 48;
const BOTTOM_MARGIN = 52;
const CONTENT_WIDTH = PAGE_WIDTH - MARGIN_X * 2;

const COLORS = {
  inkPrimary: rgb(0.086, 0.086, 0.082), // #161615
  inkSecondary: rgb(0.341, 0.337, 0.322), // #575652
  inkMuted: rgb(0.529, 0.522, 0.498), // #87857F
  obsidian: rgb(0.094, 0.094, 0.106), // #18181B
  white: rgb(1, 1, 1),
  surfaceSubtle: rgb(0.98, 0.976, 0.969), // #FAF9F7
  surfaceCompleted: rgb(0.969, 0.976, 0.969), // #F7F9F7
  pillNeutralBg: rgb(0.953, 0.949, 0.933), // #F3F2EE
  borderHairline: rgb(0.898, 0.894, 0.875), // #E5E4DF
  borderCheckbox: rgb(0.74, 0.733, 0.706), // #BDBBB4
  trackBg: rgb(0.922, 0.918, 0.898), // #EBEAE5
  emerald: rgb(0.082, 0.502, 0.239), // #15803D
  emeraldBg: rgb(0.925, 0.992, 0.953), // #ECFDF3
  emeraldBorder: rgb(0.733, 0.969, 0.816), // #BBF7D0
  amberText: rgb(0.573, 0.329, 0.047), // #92540C
  amberBg: rgb(0.996, 0.973, 0.925), // #FEF8EC
  amberBorder: rgb(0.961, 0.851, 0.659), // #F5D9A8
  strikethrough: rgb(0.62, 0.612, 0.588),
} as const;

const PROVIDER_LABELS: Record<LlmProviderName, string> = {
  openai: "OpenAI",
  anthropic: "Anthropic",
  deepseek: "DeepSeek",
  gemini: "Google Gemini",
};

let cachedFontBytesPromise: Promise<PdfFontBytes> | null = null;

async function loadBrowserFonts(): Promise<PdfFontBytes> {
  if (!cachedFontBytesPromise) {
    cachedFontBytesPromise = Promise.all([
      fetch("/fonts/Roboto-Regular.ttf").then((res) => {
        if (!res.ok) {
          throw new Error("Не удалось загрузить шрифт Roboto-Regular.ttf");
        }
        return res.arrayBuffer();
      }),
      fetch("/fonts/Roboto-Medium.ttf").then((res) => {
        if (!res.ok) {
          throw new Error("Не удалось загрузить шрифт Roboto-Medium.ttf");
        }
        return res.arrayBuffer();
      }),
    ]).then(([regular, medium]) => ({ regular, medium }));
  }

  try {
    return await cachedFontBytesPromise;
  } catch (error) {
    cachedFontBytesPromise = null;
    throw error;
  }
}

function capitalizeFirst(value: string): string {
  if (value.length === 0) {
    return value;
  }
  return value.charAt(0).toUpperCase() + value.slice(1);
}

function formatDateTimeRu(date: Date): string {
  try {
    if (Number.isNaN(date.getTime())) {
      return "";
    }
    return new Intl.DateTimeFormat("ru-RU", {
      day: "numeric",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    }).format(date);
  } catch {
    return date.toISOString().slice(0, 16).replace("T", " ");
  }
}

function createFontSanitizer(font: PDFFont): (input: string) => string {
  const supported = new Set<number>(font.getCharacterSet());

  return (input: string): string => {
    const normalized = input
      .replace(/\r\n/g, "\n")
      .replace(/\r/g, "\n")
      .replace(/\t/g, "  ")
      .replace(/\u00A0/g, " ");

    let out = "";
    for (const ch of normalized) {
      if (ch === "\n") {
        out += ch;
        continue;
      }
      const cp = ch.codePointAt(0);
      if (cp !== undefined && supported.has(cp)) {
        out += ch;
      } else if (ch === "—" || ch === "–") {
        out += supported.has(0x2014) ? "—" : "-";
      } else if (ch === "«" || ch === "»") {
        out += '"';
      }
    }
    return out;
  };
}

function breakLongToken(
  token: string,
  font: PDFFont,
  fontSize: number,
  maxWidth: number,
): string[] {
  const chunks: string[] = [];
  let current = "";

  for (const char of token) {
    const candidate = current + char;
    if (
      current.length > 0 &&
      font.widthOfTextAtSize(candidate, fontSize) > maxWidth
    ) {
      chunks.push(current);
      current = char;
    } else {
      current = candidate;
    }
  }

  if (current.length > 0) {
    chunks.push(current);
  }

  return chunks;
}

function wrapText(
  rawText: string,
  font: PDFFont,
  fontSize: number,
  maxWidth: number,
  sanitize: (s: string) => string,
): string[] {
  const clean = sanitize(rawText);
  const paragraphs = clean.split("\n");
  const lines: string[] = [];

  for (const paragraph of paragraphs) {
    const trimmed = paragraph.trim();
    if (trimmed.length === 0) {
      if (lines.length > 0 && lines[lines.length - 1] !== "") {
        lines.push("");
      }
      continue;
    }

    const words = trimmed.split(/\s+/);
    let currentLine = "";

    for (const word of words) {
      if (font.widthOfTextAtSize(word, fontSize) > maxWidth) {
        if (currentLine.length > 0) {
          lines.push(currentLine);
          currentLine = "";
        }
        const pieces = breakLongToken(word, font, fontSize, maxWidth);
        for (let i = 0; i < pieces.length - 1; i += 1) {
          lines.push(pieces[i]!);
        }
        currentLine = pieces[pieces.length - 1] ?? "";
        continue;
      }

      const candidate = currentLine ? `${currentLine} ${word}` : word;
      if (font.widthOfTextAtSize(candidate, fontSize) <= maxWidth) {
        currentLine = candidate;
      } else {
        if (currentLine.length > 0) {
          lines.push(currentLine);
        }
        currentLine = word;
      }
    }

    if (currentLine.length > 0) {
      lines.push(currentLine);
    }
  }

  return lines.length > 0 ? lines : [""];
}

function drawPill(params: {
  page: PDFPage;
  text: string;
  x: number;
  y: number;
  font: PDFFont;
  fontSize: number;
  paddingX: number;
  height: number;
  bgColor: RGB;
  borderColor: RGB;
  textColor: RGB;
}): number {
  const textWidth = params.font.widthOfTextAtSize(params.text, params.fontSize);
  const pillWidth = textWidth + params.paddingX * 2;

  params.page.drawRectangle({
    x: params.x,
    y: params.y,
    width: pillWidth,
    height: params.height,
    color: params.bgColor,
    borderColor: params.borderColor,
    borderWidth: 0.75,
  });

  const textY = params.y + (params.height - params.fontSize) / 2 + 1.1;
  params.page.drawText(params.text, {
    x: params.x + params.paddingX,
    y: textY,
    size: params.fontSize,
    font: params.font,
    color: params.textColor,
  });

  return pillWidth;
}

function toPlainUint8Array(data: Uint8Array | ArrayBuffer): Uint8Array {
  if (ArrayBuffer.isView(data)) {
    const copy = new Uint8Array(data.byteLength);
    copy.set(new Uint8Array(data.buffer, data.byteOffset, data.byteLength));
    return copy;
  }
  return new Uint8Array(data);
}

export async function generateMeetingPdfBytes(
  record: MeetingRecord,
  options: GeneratePdfOptions = {},
): Promise<Uint8Array> {
  const fonts = options.fonts ?? (await loadBrowserFonts());
  const exportedAt = options.exportedAt ?? new Date();

  const pdfDoc = await PDFDocument.create();
  pdfDoc.registerFontkit(fontkit);

  const fontRegular = await pdfDoc.embedFont(
    toPlainUint8Array(fonts.regular),
    { subset: true },
  );
  const fontMedium = await pdfDoc.embedFont(
    toPlainUint8Array(fonts.medium),
    { subset: true },
  );
  const sanitizeRegular = createFontSanitizer(fontRegular);
  const sanitizeMedium = createFontSanitizer(fontMedium);

  pdfDoc.setTitle(sanitizeMedium(record.title));
  pdfDoc.setCreator("Meeting Summary App");
  pdfDoc.setCreationDate(exportedAt);

  let page = pdfDoc.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
  let cursorY = PAGE_HEIGHT - TOP_MARGIN;

  const ensureSpace = (requiredHeight: number) => {
    if (cursorY - requiredHeight < BOTTOM_MARGIN) {
      page = pdfDoc.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
      cursorY = PAGE_HEIGHT - TOP_MARGIN;
    }
  };

  // =========================================================================
  // 1. Header Block
  // =========================================================================
  const eyebrow = sanitizeMedium("ОТЧЕТ ПО ИТОГАМ ВСТРЕЧИ");
  page.drawText(eyebrow, {
    x: MARGIN_X,
    y: cursorY - 9,
    size: 8.5,
    font: fontMedium,
    color: COLORS.inkMuted,
  });
  cursorY -= 22;

  const titleLines = wrapText(
    record.title,
    fontMedium,
    17,
    CONTENT_WIDTH,
    sanitizeMedium,
  );

  for (const line of titleLines) {
    page.drawText(line, {
      x: MARGIN_X,
      y: cursorY - 14,
      size: 17,
      font: fontMedium,
      color: COLORS.inkPrimary,
    });
    cursorY -= 22;
  }

  const createdDateStr = formatDateTimeRu(new Date(record.createdAt));
  const exportedDateStr = formatDateTimeRu(exportedAt);
  const providerLabel = PROVIDER_LABELS[record.meta.provider];
  const metaLine = sanitizeRegular(
    [
      exportedDateStr ? `Выгружено: ${exportedDateStr}` : "",
      createdDateStr ? `Разбор от: ${createdDateStr}` : "",
      `Модель: ${providerLabel} (${record.meta.model})`,
    ]
      .filter(Boolean)
      .join("   |   "),
  );

  page.drawText(metaLine, {
    x: MARGIN_X,
    y: cursorY - 8,
    size: 8.8,
    font: fontRegular,
    color: COLORS.inkSecondary,
  });
  cursorY -= 22;

  // =========================================================================
  // 2. Progress & Status Overview Bar
  // =========================================================================
  const totalTasks = record.tasks.length;
  const completedTasks = record.tasks.filter((t) => t.completed).length;
  const activeTasks = totalTasks - completedTasks;
  const progressPercent =
    totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0;

  const statusCardHeight = totalTasks > 0 ? 48 : 34;
  page.drawRectangle({
    x: MARGIN_X,
    y: cursorY - statusCardHeight,
    width: CONTENT_WIDTH,
    height: statusCardHeight,
    color: COLORS.surfaceSubtle,
    borderColor: COLORS.borderHairline,
    borderWidth: 0.8,
  });

  const leftStatusLabel = sanitizeMedium("Актуальный статус задач");
  page.drawText(leftStatusLabel, {
    x: MARGIN_X + 14,
    y: cursorY - 19,
    size: 9.5,
    font: fontMedium,
    color: COLORS.inkPrimary,
  });

  const rightStatusText = sanitizeMedium(
    totalTasks > 0
      ? `Выполнено: ${completedTasks} из ${totalTasks} (${progressPercent}%)   |   В работе: ${activeTasks}`
      : "Конкретных задач нет",
  );
  const rightStatusWidth = fontMedium.widthOfTextAtSize(rightStatusText, 9);
  page.drawText(rightStatusText, {
    x: MARGIN_X + CONTENT_WIDTH - 14 - rightStatusWidth,
    y: cursorY - 19,
    size: 9,
    font: fontMedium,
    color:
      totalTasks > 0 && completedTasks === totalTasks
        ? COLORS.emerald
        : COLORS.inkSecondary,
  });

  if (totalTasks > 0) {
    const barX = MARGIN_X + 14;
    const barY = cursorY - 36;
    const barWidth = CONTENT_WIDTH - 28;
    const barHeight = 5;

    page.drawRectangle({
      x: barX,
      y: barY,
      width: barWidth,
      height: barHeight,
      color: COLORS.trackBg,
    });

    if (progressPercent > 0) {
      const fillWidth = Math.max(4, (barWidth * progressPercent) / 100);
      page.drawRectangle({
        x: barX,
        y: barY,
        width: fillWidth,
        height: barHeight,
        color: progressPercent === 100 ? COLORS.emerald : COLORS.obsidian,
      });
    }
  }

  cursorY -= statusCardHeight + 22;

  // =========================================================================
  // 3. Section 1 — Резюме встречи
  // =========================================================================
  page.drawText(sanitizeMedium("Резюме встречи"), {
    x: MARGIN_X,
    y: cursorY - 11,
    size: 12,
    font: fontMedium,
    color: COLORS.inkPrimary,
  });
  cursorY -= 20;

  const summaryFontSize = 10;
  const summaryLineHeight = 15;
  const summaryPaddingX = 15;
  const summaryPaddingY = 13;
  const summaryLines = wrapText(
    record.summary,
    fontRegular,
    summaryFontSize,
    CONTENT_WIDTH - summaryPaddingX * 2 - 4,
    sanitizeRegular,
  );

  const summaryBoxHeight =
    summaryPaddingY * 2 + summaryLines.length * summaryLineHeight;
  ensureSpace(summaryBoxHeight + 16);

  page.drawRectangle({
    x: MARGIN_X,
    y: cursorY - summaryBoxHeight,
    width: CONTENT_WIDTH,
    height: summaryBoxHeight,
    color: COLORS.surfaceSubtle,
    borderColor: COLORS.borderHairline,
    borderWidth: 0.8,
  });

  // Left editorial accent bar
  page.drawRectangle({
    x: MARGIN_X,
    y: cursorY - summaryBoxHeight,
    width: 3,
    height: summaryBoxHeight,
    color: COLORS.obsidian,
  });

  let summaryTextY = cursorY - summaryPaddingY - summaryFontSize + 1;
  for (const line of summaryLines) {
    if (line.length > 0) {
      page.drawText(line, {
        x: MARGIN_X + summaryPaddingX + 2,
        y: summaryTextY,
        size: summaryFontSize,
        font: fontRegular,
        color: COLORS.inkPrimary,
      });
    }
    summaryTextY -= summaryLineHeight;
  }

  cursorY -= summaryBoxHeight + 24;

  // =========================================================================
  // 4. Section 2 — Список задач
  // =========================================================================
  ensureSpace(64);
  page.drawText(sanitizeMedium("Список задач"), {
    x: MARGIN_X,
    y: cursorY - 11,
    size: 12,
    font: fontMedium,
    color: COLORS.inkPrimary,
  });

  if (totalTasks > 0) {
    const countLabel = sanitizeRegular(`Всего пунктов: ${totalTasks}`);
    const countWidth = fontRegular.widthOfTextAtSize(countLabel, 9);
    page.drawText(countLabel, {
      x: MARGIN_X + CONTENT_WIDTH - countWidth,
      y: cursorY - 10,
      size: 9,
      font: fontRegular,
      color: COLORS.inkMuted,
    });
  }
  cursorY -= 20;

  if (totalTasks === 0) {
    const emptyMessage = record.hadInitialTasks
      ? "Все задачи по этой встрече были удалены пользователем."
      : "На встрече не обсуждали задачи — конкретных поручений не зафиксировано.";

    const emptyLines = wrapText(
      emptyMessage,
      fontRegular,
      10,
      CONTENT_WIDTH - 28,
      sanitizeRegular,
    );
    const emptyBoxHeight = 24 + emptyLines.length * 14;
    ensureSpace(emptyBoxHeight);

    page.drawRectangle({
      x: MARGIN_X,
      y: cursorY - emptyBoxHeight,
      width: CONTENT_WIDTH,
      height: emptyBoxHeight,
      color: COLORS.surfaceSubtle,
      borderColor: COLORS.borderHairline,
      borderWidth: 0.8,
    });

    let ey = cursorY - 12 - 9;
    for (const line of emptyLines) {
      page.drawText(line, {
        x: MARGIN_X + 14,
        y: ey,
        size: 10,
        font: fontRegular,
        color: COLORS.inkSecondary,
      });
      ey -= 14;
    }

    cursorY -= emptyBoxHeight;
  } else {
    const taskFontSize = 10.2;
    const taskLineHeight = 14.5;
    const statusBadgeWidthReserve = 84;
    const textLeftOffset = 36;
    const taskTextMaxWidth =
      CONTENT_WIDTH - textLeftOffset - statusBadgeWidthReserve - 14;

    for (let idx = 0; idx < record.tasks.length; idx += 1) {
      const task = record.tasks[idx]!;
      const titleText = capitalizeFirst(task.description);
      const descLines = wrapText(
        titleText,
        fontMedium,
        taskFontSize,
        taskTextMaxWidth,
        sanitizeMedium,
      );

      const hasMeta = task.assignee !== null || task.deadline !== null;
      const cardPaddingY = 11;
      const metaRowHeight = hasMeta ? 22 : 0;
      const cardHeight =
        cardPaddingY * 2 + descLines.length * taskLineHeight + metaRowHeight;

      ensureSpace(cardHeight + 8);

      const cardBottomY = cursorY - cardHeight;

      page.drawRectangle({
        x: MARGIN_X,
        y: cardBottomY,
        width: CONTENT_WIDTH,
        height: cardHeight,
        color: task.completed ? COLORS.surfaceCompleted : COLORS.white,
        borderColor: task.completed
          ? COLORS.emeraldBorder
          : COLORS.borderHairline,
        borderWidth: 0.85,
      });

      // Checkbox square (13 x 13 pt)
      const checkboxSize = 13;
      const checkboxX = MARGIN_X + 13;
      const checkboxY = cursorY - cardPaddingY - checkboxSize + 1;

      if (task.completed) {
        page.drawRectangle({
          x: checkboxX,
          y: checkboxY,
          width: checkboxSize,
          height: checkboxSize,
          color: COLORS.emerald,
          borderColor: COLORS.emerald,
          borderWidth: 1,
        });

        // Crisp vector checkmark
        page.drawLine({
          start: { x: checkboxX + 3, y: checkboxY + 6.5 },
          end: { x: checkboxX + 5.5, y: checkboxY + 3.8 },
          thickness: 1.5,
          color: COLORS.white,
        });
        page.drawLine({
          start: { x: checkboxX + 5.3, y: checkboxY + 3.8 },
          end: { x: checkboxX + 10.2, y: checkboxY + 9.4 },
          thickness: 1.5,
          color: COLORS.white,
        });
      } else {
        page.drawRectangle({
          x: checkboxX,
          y: checkboxY,
          width: checkboxSize,
          height: checkboxSize,
          color: COLORS.white,
          borderColor: COLORS.borderCheckbox,
          borderWidth: 1.1,
        });
      }

      // Status pill on top-right of task card
      const statusText = sanitizeMedium(
        task.completed ? "ВЫПОЛНЕНО" : "В РАБОТЕ",
      );
      const statusTextWidth = fontMedium.widthOfTextAtSize(statusText, 7.5);
      const statusPillPadX = 7;
      const statusPillWidth = statusTextWidth + statusPillPadX * 2;
      const statusPillHeight = 15;

      drawPill({
        page,
        text: statusText,
        x: MARGIN_X + CONTENT_WIDTH - 12 - statusPillWidth,
        y: cursorY - cardPaddingY - statusPillHeight + 2,
        font: fontMedium,
        fontSize: 7.5,
        paddingX: statusPillPadX,
        height: statusPillHeight,
        bgColor: task.completed ? COLORS.emeraldBg : COLORS.pillNeutralBg,
        borderColor: task.completed
          ? COLORS.emeraldBorder
          : COLORS.borderHairline,
        textColor: task.completed ? COLORS.emerald : COLORS.inkSecondary,
      });

      // Task description lines (+ strikethrough when completed)
      let lineY = cursorY - cardPaddingY - taskFontSize + 1.5;
      const textX = MARGIN_X + textLeftOffset;

      for (const line of descLines) {
        page.drawText(line, {
          x: textX,
          y: lineY,
          size: taskFontSize,
          font: fontMedium,
          color: task.completed ? COLORS.inkMuted : COLORS.inkPrimary,
        });

        if (task.completed && line.length > 0) {
          const lineWidth = fontMedium.widthOfTextAtSize(line, taskFontSize);
          const strikeY = lineY + taskFontSize * 0.32;
          page.drawLine({
            start: { x: textX, y: strikeY },
            end: { x: textX + lineWidth, y: strikeY },
            thickness: 0.85,
            color: COLORS.strikethrough,
          });
        }

        lineY -= taskLineHeight;
      }

      // Optional Assignee & Deadline badges
      if (hasMeta) {
        let pillX = textX;
        const pillY = cardBottomY + 9;
        const pillHeight = 15.5;

        if (task.assignee) {
          const assigneeLabel = sanitizeRegular(
            `Ответственный: ${task.assignee}`,
          );
          const widthUsed = drawPill({
            page,
            text: assigneeLabel,
            x: pillX,
            y: pillY,
            font: fontRegular,
            fontSize: 8.3,
            paddingX: 7,
            height: pillHeight,
            bgColor: COLORS.pillNeutralBg,
            borderColor: COLORS.borderHairline,
            textColor: COLORS.inkPrimary,
          });
          pillX += widthUsed + 6;
        }

        if (task.deadline) {
          const deadlineLabel = sanitizeRegular(`Срок: ${task.deadline}`);
          drawPill({
            page,
            text: deadlineLabel,
            x: pillX,
            y: pillY,
            font: fontRegular,
            fontSize: 8.3,
            paddingX: 7,
            height: pillHeight,
            bgColor: COLORS.amberBg,
            borderColor: COLORS.amberBorder,
            textColor: COLORS.amberText,
          });
        }
      }

      cursorY -= cardHeight + 7;
    }
  }

  // =========================================================================
  // 5. Footers with Page Numbers on All Pages
  // =========================================================================
  const pages = pdfDoc.getPages();
  const totalPages = pages.length;

  for (let i = 0; i < totalPages; i += 1) {
    const currentPage = pages[i]!;
    const footerLineY = 34;

    currentPage.drawLine({
      start: { x: MARGIN_X, y: footerLineY },
      end: { x: PAGE_WIDTH - MARGIN_X, y: footerLineY },
      thickness: 0.6,
      color: COLORS.borderHairline,
    });

    const footerLeft = sanitizeRegular(
      "Резюме встречи — актуальный список задач на момент выгрузки",
    );
    currentPage.drawText(footerLeft, {
      x: MARGIN_X,
      y: 21,
      size: 8,
      font: fontRegular,
      color: COLORS.inkMuted,
    });

    const pageLabel = sanitizeRegular(`Страница ${i + 1} из ${totalPages}`);
    const pageLabelWidth = fontRegular.widthOfTextAtSize(pageLabel, 8);
    currentPage.drawText(pageLabel, {
      x: PAGE_WIDTH - MARGIN_X - pageLabelWidth,
      y: 21,
      size: 8,
      font: fontRegular,
      color: COLORS.inkMuted,
    });
  }

  return pdfDoc.save();
}

export function buildPdfFilename(exportedAt: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  const datePart = `${exportedAt.getFullYear()}-${pad(exportedAt.getMonth() + 1)}-${pad(exportedAt.getDate())}`;
  const timePart = `${pad(exportedAt.getHours())}${pad(exportedAt.getMinutes())}`;
  return `meeting-tasks-${datePart}-${timePart}.pdf`;
}

export async function downloadMeetingPdf(record: MeetingRecord): Promise<void> {
  const pdfBytes = await generateMeetingPdfBytes(record);
  const safeBuffer = new Uint8Array(pdfBytes.byteLength);
  safeBuffer.set(pdfBytes);

  const blob = new Blob([safeBuffer], { type: "application/pdf" });
  const url = URL.createObjectURL(blob);

  try {
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = buildPdfFilename();
    anchor.style.display = "none";
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
  } finally {
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}
