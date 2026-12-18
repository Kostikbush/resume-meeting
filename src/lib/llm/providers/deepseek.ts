import { AppError } from "../../errors";
import { extractJsonPayload } from "../sanitize";
import { fetchProviderJson } from "./http";
import type { LlmCompletionInput, LlmProviderAdapter } from "./types";

interface DeepSeekChatCompletionResponse {
  choices?: Array<{
    finish_reason?: string;
    message?: {
      content?: string | null;
    };
  }>;
}

function supportsThinkingToggle(model: string): boolean {
  const normalized = model.toLowerCase();
  return (
    normalized.startsWith("deepseek-v4") ||
    normalized.startsWith("deepseek-flash")
  );
}

export const deepSeekProvider: LlmProviderAdapter = {
  async complete({
    config,
    systemPrompt,
    userPrompt,
    signal,
    fetchImpl,
  }: LlmCompletionInput): Promise<unknown> {
    const payload: Record<string, unknown> = {
      model: config.model,
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: userPrompt },
      ],
      response_format: { type: "json_object" },
      max_tokens: 4096,
    };

    if (supportsThinkingToggle(config.model)) {
      payload.thinking = { type: "disabled" };
    }

    const data = await fetchProviderJson<DeepSeekChatCompletionResponse>(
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
      "DeepSeek",
    );

    const firstChoice = data.choices?.[0];
    if (firstChoice?.finish_reason === "length") {
      throw AppError.upstream(
        "Ответ модели был обрезан из-за превышения лимита токенов. Попробуйте сократить текст встречи.",
      );
    }

    const content = firstChoice?.message?.content;
    if (typeof content !== "string" || content.trim().length === 0) {
      throw AppError.invalidModelOutput(
        new Error("DeepSeek returned empty message content"),
      );
    }

    return extractJsonPayload(content);
  },
};
