import {
  type LlmProviderName,
  type MeetingSummary,
  RawLlmSummarySchema,
  type SummarizeMeta,
  SummarizeRequestSchema,
} from "../contracts";
import { AppError } from "../errors";
import { resolveLlmConfig } from "./config";
import { buildUserPrompt, SYSTEM_PROMPT } from "./prompt";
import { anthropicProvider } from "./providers/anthropic";
import { deepSeekProvider } from "./providers/deepseek";
import { geminiProvider } from "./providers/gemini";
import { openAiProvider } from "./providers/openai";
import type { LlmProviderAdapter } from "./providers/types";
import { sanitizeMeetingSummary } from "./sanitize";

const PROVIDERS: Record<LlmProviderName, LlmProviderAdapter> = {
  openai: openAiProvider,
  anthropic: anthropicProvider,
  deepseek: deepSeekProvider,
  gemini: geminiProvider,
};

export interface SummarizeServiceOptions {
  env?: NodeJS.ProcessEnv;
  fetchImpl?: typeof fetch;
  signal?: AbortSignal;
}

export interface SummarizeServiceResult {
  data: MeetingSummary;
  meta: SummarizeMeta;
}

export async function summarizeMeetingTranscript(
  transcript: string,
  options: SummarizeServiceOptions = {},
): Promise<SummarizeServiceResult> {
  const parsedInput = SummarizeRequestSchema.safeParse({ transcript });
  if (!parsedInput.success) {
    const firstIssue = parsedInput.error.issues[0];
    throw AppError.validation(
      firstIssue?.message ?? "Некорректный текст встречи.",
    );
  }

  const config = resolveLlmConfig(options.env ?? process.env);
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  const adapter = PROVIDERS[config.provider];

  const timeoutController = new AbortController();
  const timeoutId = setTimeout(() => {
    timeoutController.abort(new DOMException("LLM request timed out", "TimeoutError"));
  }, config.timeoutMs);

  const onExternalAbort = () => {
    timeoutController.abort(options.signal?.reason);
  };

  if (options.signal) {
    if (options.signal.aborted) {
      clearTimeout(timeoutId);
      throw AppError.timeout(options.signal.reason);
    }
    options.signal.addEventListener("abort", onExternalAbort, { once: true });
  }

  const startedAt = performance.now();

  try {
    const rawPayload = await adapter.complete({
      config,
      systemPrompt: SYSTEM_PROMPT,
      userPrompt: buildUserPrompt(parsedInput.data.transcript),
      signal: timeoutController.signal,
      fetchImpl,
    });

    const parsedOutput = RawLlmSummarySchema.safeParse(rawPayload);
    if (!parsedOutput.success) {
      throw AppError.invalidModelOutput(parsedOutput.error);
    }

    const sanitized = sanitizeMeetingSummary(parsedOutput.data);
    const durationMs = Math.max(1, Math.round(performance.now() - startedAt));

    return {
      data: sanitized,
      meta: {
        provider: config.provider,
        model: config.model,
        durationMs,
      },
    };
  } finally {
    clearTimeout(timeoutId);
    options.signal?.removeEventListener("abort", onExternalAbort);
  }
}
