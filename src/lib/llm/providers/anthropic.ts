import { AppError } from "../../errors";
import { MEETING_SUMMARY_JSON_SCHEMA } from "../prompt";
import { extractJsonPayload } from "../sanitize";
import { fetchProviderJson } from "./http";
import type { LlmCompletionInput, LlmProviderAdapter } from "./types";

interface AnthropicContentBlock {
  type: string;
  name?: string;
  input?: unknown;
  text?: string;
}

interface AnthropicMessagesResponse {
  stop_reason?: string | null;
  content?: AnthropicContentBlock[];
}

const SUMMARY_TOOL_NAME = "submit_meeting_summary";

export const anthropicProvider: LlmProviderAdapter = {
  async complete({
    config,
    systemPrompt,
    userPrompt,
    signal,
    fetchImpl,
  }: LlmCompletionInput): Promise<unknown> {
    const payload = {
      model: config.model,
      max_tokens: 4096,
      system: systemPrompt,
      messages: [{ role: "user", content: userPrompt }],
      tools: [
        {
          name: SUMMARY_TOOL_NAME,
          description:
            "Сохранить структурированное резюме встречи и список извлеченных задач.",
          input_schema: MEETING_SUMMARY_JSON_SCHEMA,
        },
      ],
      tool_choice: {
        type: "tool",
        name: SUMMARY_TOOL_NAME,
      },
    };

    const data = await fetchProviderJson<AnthropicMessagesResponse>(
      fetchImpl,
      `${config.baseUrl}/messages`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-api-key": config.apiKey,
          "anthropic-version": "2023-06-01",
        },
        body: JSON.stringify(payload),
        signal,
      },
      "Anthropic",
    );

    if (data.stop_reason === "max_tokens") {
      throw AppError.upstream(
        "Ответ модели был обрезан из-за лимита токенов. Попробуйте сократить текст встречи.",
      );
    }

    const toolBlock = data.content?.find(
      (block) => block.type === "tool_use" && block.name === SUMMARY_TOOL_NAME,
    );

    if (toolBlock && toolBlock.input !== undefined) {
      return toolBlock.input;
    }

    const textBlock = data.content?.find(
      (block) => block.type === "text" && typeof block.text === "string",
    );

    if (textBlock?.text) {
      return extractJsonPayload(textBlock.text);
    }

    throw AppError.invalidModelOutput(
      new Error("Anthropic response did not contain structured tool output"),
    );
  },
};
