import { beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/summarize/route";
import type { SummarizeApiResponse } from "@/lib/contracts";
import * as llmService from "@/lib/llm/service";
import { summarizeRateLimiter } from "@/lib/rate-limit";

function buildJsonRequest(
  body: unknown,
  headers: Record<string, string> = {},
): Request {
  return new Request("http://localhost:3000/api/summarize", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-forwarded-for": "203.0.113.10",
      ...headers,
    },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

describe("POST /api/summarize", () => {
  beforeEach(() => {
    summarizeRateLimiter.reset();
    vi.restoreAllMocks();
  });

  it("returns 400 VALIDATION_ERROR on empty or whitespace transcript without calling LLM", async () => {
    const spy = vi.spyOn(llmService, "summarizeMeetingTranscript");

    const response = await POST(buildJsonRequest({ transcript: "   \n  " }));
    const payload = (await response.json()) as SummarizeApiResponse;

    expect(response.status).toBe(400);
    expect(payload.ok).toBe(false);
    if (!payload.ok) {
      expect(payload.error.code).toBe("VALIDATION_ERROR");
    }
    expect(spy).not.toHaveBeenCalled();
  });

  it("returns 400 VALIDATION_ERROR on malformed JSON or wrong Content-Type", async () => {
    const badJsonRes = await POST(buildJsonRequest("{invalid-json"));
    expect(badJsonRes.status).toBe(400);

    const wrongTypeRes = await POST(
      new Request("http://localhost:3000/api/summarize", {
        method: "POST",
        headers: { "Content-Type": "text/plain" },
        body: "plain text",
      }),
    );
    expect(wrongTypeRes.status).toBe(400);
  });

  it("returns 200 with structured summary and tasks when LLM succeeds", async () => {
    vi.spyOn(llmService, "summarizeMeetingTranscript").mockResolvedValueOnce({
      data: {
        summary: "Команда договорилась выпустить первую версию в пятницу.",
        tasks: [
          { description: "подготовить макет", assignee: "Аня", deadline: null },
          { description: "проверить форму", assignee: "Борис", deadline: null },
        ],
      },
      meta: {
        provider: "openai",
        model: "gpt-6.2-sol",
        durationMs: 840,
      },
    });

    const response = await POST(
      buildJsonRequest({
        transcript:
          "Договорились выпустить первую версию в пятницу. Аня подготовит макет, Борис проверит форму.",
      }),
    );
    const payload = (await response.json()) as SummarizeApiResponse;

    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(payload).toEqual({
      ok: true,
      data: {
        summary: "Команда договорилась выпустить первую версию в пятницу.",
        tasks: [
          { description: "подготовить макет", assignee: "Аня", deadline: null },
          { description: "проверить форму", assignee: "Борис", deadline: null },
        ],
      },
      meta: {
        provider: "openai",
        model: "gpt-6.2-sol",
        durationMs: 840,
      },
    });
  });

  it("enforces per-IP rate limiting with HTTP 429 and Retry-After header", async () => {
    vi.spyOn(llmService, "summarizeMeetingTranscript").mockResolvedValue({
      data: { summary: "Ок", tasks: [] },
      meta: { provider: "openai", model: "gpt-6.2-sol", durationMs: 100 },
    });

    for (let i = 0; i < 15; i += 1) {
      const okRes = await POST(buildJsonRequest({ transcript: "Встреча" }));
      expect(okRes.status).toBe(200);
    }

    const limitedRes = await POST(buildJsonRequest({ transcript: "Встреча" }));
    const payload = (await limitedRes.json()) as SummarizeApiResponse;

    expect(limitedRes.status).toBe(429);
    expect(limitedRes.headers.get("Retry-After")).toBeTruthy();
    expect(payload.ok).toBe(false);
    if (!payload.ok) {
      expect(payload.error.code).toBe("RATE_LIMITED");
    }
  });
});
