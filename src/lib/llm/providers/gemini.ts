import { AppError } from "../../errors";
import { extractJsonPayload } from "../sanitize";
import { fetchProviderJson } from "./http";
import type { LlmCompletionInput, LlmProviderAdapter } from "./types";

interface GeminiPart {
  text?: string;
  thought?: boolean;
}

interface GeminiGenerateContentResponse {
  promptFeedback?: {
    blockReason?: string;
  };
  candidates?: Array<{
    finishReason?: string;
    content?: {
      parts?: GeminiPart[];
    };
  }>;
}

const DEFAULT_FALLBACK_MODELS = [
  "gemini-3.1-flash-lite",
  "gemini-flash-lite-latest",
  "gemini-3.5-flash-lite",
] as const;

const GEMINI_RESPONSE_SCHEMA = {
  type: "OBJECT",
  required: ["summary", "tasks"],
  properties: {
    summary: {
      type: "STRING",
      description:
        "Краткое резюме встречи (1-4 предложения) на языке расшифровки.",
    },
    tasks: {
      type: "ARRAY",
      description:
        "Список конкретных задач, о которых договорились на встрече, либо пустой массив [].",
      items: {
        type: "OBJECT",
        required: ["description", "assignee", "deadline"],
        properties: {
          description: {
            type: "STRING",
            description:
              "Краткая формулировка задачи без дублирования ответственного и срока.",
          },
          assignee: {
            type: "STRING",
            nullable: true,
            description:
              "Имя или роль ответственного, только если явно названы на встрече, иначе null.",
          },
          deadline: {
            type: "STRING",
            nullable: true,
            description:
              "Срок выполнения именно этой задачи, только если явно озвучен, иначе null.",
          },
        },
      },
    },
  },
} as const;

function isTransientHighDemandError(error: unknown): boolean {
  return (
    error instanceof AppError &&
    error.code === "UPSTREAM_ERROR" &&
    /HTTP 503/i.test(error.message)
  );
}

async function callSingleGeminiModel(
  model: string,
  { config, systemPrompt, userPrompt, signal, fetchImpl }: LlmCompletionInput,
): Promise<unknown> {
  const payload = {
    systemInstruction: {
      parts: [{ text: systemPrompt }],
    },
    contents: [
      {
        role: "user",
        parts: [{ text: userPrompt }],
      },
    ],
    generationConfig: {
      responseMimeType: "application/json",
      responseSchema: GEMINI_RESPONSE_SCHEMA,
      maxOutputTokens: 8192,
    },
  };

  const endpoint = `${config.baseUrl}/models/${encodeURIComponent(model)}:generateContent`;

  const data = await fetchProviderJson<GeminiGenerateContentResponse>(
    fetchImpl,
    endpoint,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": config.apiKey,
      },
      body: JSON.stringify(payload),
      signal,
    },
    "Google Gemini",
  );

  if (data.promptFeedback?.blockReason) {
    throw AppError.upstream(
      "Языковая модель отклонила обработку данного текста фильтрами безопасности.",
    );
  }

  const firstCandidate = data.candidates?.[0];
  if (firstCandidate?.finishReason === "MAX_TOKENS") {
    throw AppError.upstream(
      "Ответ модели был обрезан из-за превышения лимита токенов. Попробуйте сократить текст встречи.",
    );
  }

  const parts = firstCandidate?.content?.parts ?? [];
  const outputText = parts
    .filter((part) => !part.thought && typeof part.text === "string")
    .map((part) => part.text)
    .join("")
    .trim();

  if (outputText.length === 0) {
    throw AppError.invalidModelOutput(
      new Error("Gemini returned empty candidate content"),
    );
  }

  return extractJsonPayload(outputText);
}

export const geminiProvider: LlmProviderAdapter = {
  async complete(input: LlmCompletionInput): Promise<unknown> {
    const candidateModels = [
      input.config.model,
      ...DEFAULT_FALLBACK_MODELS.filter((m) => m !== input.config.model),
    ];

    let lastError: unknown;

    for (let i = 0; i < candidateModels.length; i += 1) {
      const model = candidateModels[i]!;
      try {
        return await callSingleGeminiModel(model, input);
      } catch (error) {
        lastError = error;
        const canFailover =
          i < candidateModels.length - 1 &&
          !input.signal.aborted &&
          isTransientHighDemandError(error);

        if (!canFailover) {
          throw error;
        }
      }
    }

    throw lastError;
  },
};
