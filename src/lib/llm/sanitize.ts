import {
  type MeetingSummary,
  MeetingSummarySchema,
  type RawLlmSummary,
  type TaskItem,
} from "../contracts";
import { AppError } from "../errors";

const PLACEHOLDER_PATTERN =
  /^(?:нет|не\s+указан[оаы]?|не\s+назначен[оаы]?|не\s+определен[оаы]?|не\s+уточн(?:ен[оаы]?|или|ялось)|не\s+обсуждал(?:ось|ись|и)|неизвестн[оаы]?|отсутству[ею]т|без\s+срока|без\s+ответственного|null|none|n\/a|na|tbd|unknown|undefined|-+|—+|–+)$/iu;

const LEADING_BULLET_PATTERN = /^(?:[-•*—–]|\d+[.)])\s+/u;

export function normalizeOptionalField(
  value: string | null | undefined,
): string | null {
  if (typeof value !== "string") {
    return null;
  }

  const cleaned = value
    .replace(/\s+/g, " ")
    .replace(/^[\s—–-]+|[\s—–-]+$/g, "")
    .trim();

  if (cleaned.length === 0 || PLACEHOLDER_PATTERN.test(cleaned)) {
    return null;
  }

  return cleaned;
}

function normalizeTaskDescription(raw: string): string {
  return raw
    .replace(/\s+/g, " ")
    .trim()
    .replace(LEADING_BULLET_PATTERN, "")
    .replace(/\.+$/, "")
    .trim();
}

function normalizeSummaryText(raw: string): string {
  return raw
    .replace(/\r\n/g, "\n")
    .split(/\n{2,}/)
    .map((paragraph) => paragraph.replace(/\s+/g, " ").trim())
    .filter((paragraph) => paragraph.length > 0)
    .join("\n\n");
}

export function sanitizeMeetingSummary(raw: RawLlmSummary): MeetingSummary {
  const summary = normalizeSummaryText(raw.summary);
  if (summary.length === 0) {
    throw AppError.invalidModelOutput(
      new Error("Model returned an empty meeting summary"),
    );
  }

  const seenKeys = new Set<string>();
  const tasks: TaskItem[] = [];

  for (const item of raw.tasks) {
    const description = normalizeTaskDescription(item.description);
    if (description.length === 0 || PLACEHOLDER_PATTERN.test(description)) {
      continue;
    }

    const assignee = normalizeOptionalField(item.assignee);
    const deadline = normalizeOptionalField(item.deadline);

    const dedupeKey = `${description.toLowerCase()}|${assignee?.toLowerCase() ?? ""}|${deadline?.toLowerCase() ?? ""}`;
    if (seenKeys.has(dedupeKey)) {
      continue;
    }

    seenKeys.add(dedupeKey);
    tasks.push({
      description,
      assignee,
      deadline,
    });
  }

  const parsed = MeetingSummarySchema.safeParse({ summary, tasks });
  if (!parsed.success) {
    throw AppError.invalidModelOutput(parsed.error);
  }

  return parsed.data;
}

export function extractJsonPayload(rawText: string): unknown {
  const trimmed = rawText.trim();
  if (trimmed.length === 0) {
    throw AppError.invalidModelOutput(new Error("Empty LLM response body"));
  }

  const fenceMatch = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(trimmed);
  const candidate = fenceMatch?.[1]?.trim() ?? trimmed;

  try {
    return JSON.parse(candidate);
  } catch {
    const firstBrace = candidate.indexOf("{");
    const lastBrace = candidate.lastIndexOf("}");

    if (firstBrace !== -1 && lastBrace > firstBrace) {
      const sliced = candidate.slice(firstBrace, lastBrace + 1);
      try {
        return JSON.parse(sliced);
      } catch (innerError) {
        throw AppError.invalidModelOutput(innerError);
      }
    }

    throw AppError.invalidModelOutput(
      new Error("Failed to parse JSON from model response"),
    );
  }
}
