import { AppError } from "../../errors";
import { MEETING_SUMMARY_JSON_SCHEMA } from "../prompt";
import { extractJsonPayload } from "../sanitize";
import { fetchProviderJson } from "./http";
import type { LlmCompletionInput, LlmProviderAdapter } from "./types";

interface OpenAiChatCompletionResponse {
  choices?: Array<{
    finish_reason?: string;
    message?: {
      content?: string | null;
      refusal?: string | null;
    };
  }>;
}

function isOfficialOpenAiEndpoint(baseUrl: string): boolean {
  try {
    const parsed = new URL(baseUrl);
    return parsed.hostname === "api.openai.com";
  } catch {
    return false;
  }
}

export const openAiProvider: LlmProviderAdapter = {
  async complete({
    config,
    systemPrompt,
    userPrompt,
    signal,
    fetchImpl,
  }: LlmCompletionInput): Promise<unknown> {
    const useStrictJsonSchema = isOfficialOpenAiEndpoint(config.baseUrl);

    const payload = {
      model: config.model,
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: userPrompt },
      ],
      response_format: useStrictJsonSchema
        ? {
            type: "json_schema",
            json_schema: {
              name: "meeting_summary",
              strict: true,
              schema: MEETING_SUMMARY_JSON_SCHEMA,
            },
          }
        : { type: "json_object" },
      max_completion_tokens: 8192,
    };

    const data = await fetchProviderJson<OpenAiChatCompletionResponse>(
      fetchImpl,
      `${config.baseUrl}/chat/completions`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${config.apiKey}`,
        },
        body: JSON.stringify(payload),
        signal,
      },
      "OpenAI",
    );

    const firstChoice = data.choices?.[0];
    if (firstChoice?.message?.refusal) {
      throw AppError.upstream(
        "Языковая модель отклонила запрос на обработку данного текста.",
      );
    }

    if (firstChoice?.finish_reason === "length") {
      throw AppError.upstream(
        "Ответ модели был обрезан из-за превышения лимита токенов. Попробуйте сократить текст встречи.",
      );
    }

    const content = firstChoice?.message?.content;
    if (typeof content !== "string" || content.trim().length === 0) {
      throw AppError.invalidModelOutput(
        new Error("OpenAI returned empty message content"),
      );
    }

    return extractJsonPayload(content);
  },
};
