import { describe, expect, it, vi } from "vitest";
import { AppError } from "@/lib/errors";
import { resolveLlmConfig } from "@/lib/llm/config";
import { summarizeMeetingTranscript } from "@/lib/llm/service";

function makeEnv(overrides: Record<string, string | undefined>): NodeJS.ProcessEnv {
  return {
    NODE_ENV: "test",
    ...overrides,
  };
}

describe("resolveLlmConfig", () => {
  it("auto-detects provider from configured API key", () => {
    const openai = resolveLlmConfig(makeEnv({ OPENAI_API_KEY: "sk-openai" }));
    expect(openai.provider).toBe("openai");
    expect(openai.model).toBe("gpt-6.2-sol");

    const anthropic = resolveLlmConfig(
      makeEnv({ ANTHROPIC_API_KEY: "sk-ant" }),
    );
    expect(anthropic.provider).toBe("anthropic");
    expect(anthropic.model).toBe("claude-sonnet-5-5");

    const deepseek = resolveLlmConfig(makeEnv({ DEEPSEEK_API_KEY: "sk-ds" }));
    expect(deepseek.provider).toBe("deepseek");
    expect(deepseek.model).toBe("deepseek-v4-pro");

    const gemini = resolveLlmConfig(makeEnv({ GEMINI_API_KEY: "AIza-test" }));
    expect(gemini.provider).toBe("gemini");
    expect(gemini.model).toBe("gemini-3.1-flash-lite");
  });

  it("respects explicit LLM_PROVIDER and LLM_MODEL overrides", () => {
    const config = resolveLlmConfig(
      makeEnv({
        OPENAI_API_KEY: "sk-openai",
        DEEPSEEK_API_KEY: "sk-ds",
        LLM_PROVIDER: "deepseek",
        LLM_MODEL: "deepseek-flash",
      }),
    );

    expect(config.provider).toBe("deepseek");
    expect(config.model).toBe("deepseek-flash");
  });

  it("throws CONFIG_ERROR when no API keys are present", () => {
    expect(() => resolveLlmConfig(makeEnv({}))).toThrowError(AppError);
    try {
      resolveLlmConfig(makeEnv({}));
    } catch (err) {
      expect(err).toBeInstanceOf(AppError);
      expect((err as AppError).code).toBe("CONFIG_ERROR");
      expect((err as AppError).status).toBe(503);
    }
  });
});

describe("summarizeMeetingTranscript across providers", () => {
  it("calls OpenAI Chat Completions with strict json_schema", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          choices: [
            {
              finish_reason: "stop",
              message: {
                content: JSON.stringify({
                  summary:
                    "Команда договорилась выпустить первую версию в пятницу.",
                  tasks: [
                    {
                      description: "подготовить макет",
                      assignee: "Аня",
                      deadline: null,
                    },
                  ],
                }),
              },
            },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );

    const result = await summarizeMeetingTranscript(
      "Договорились выпустить первую версию в пятницу. Аня подготовит макет.",
      {
        env: makeEnv({ OPENAI_API_KEY: "sk-test" }),
        fetchImpl: fetchMock,
      },
    );

    expect(result.meta.provider).toBe("openai");
    expect(result.data.tasks).toEqual([
      { description: "подготовить макет", assignee: "Аня", deadline: null },
    ]);

    const [calledUrl, calledInit] = fetchMock.mock.calls[0]!;
    expect(calledUrl).toBe("https://api.openai.com/v1/chat/completions");
    const parsedBody = JSON.parse(calledInit?.body as string);
    expect(parsedBody.response_format.type).toBe("json_schema");
    expect(parsedBody.temperature).toBeUndefined();
  });

  it("calls Anthropic Messages API with forced structured tool_choice", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          stop_reason: "tool_use",
          content: [
            {
              type: "tool_use",
              name: "submit_meeting_summary",
              input: {
                summary: "Обсудили текущие метрики продукта.",
                tasks: [],
              },
            },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );

    const result = await summarizeMeetingTranscript(
      "Обсудили текущие метрики продукта, задач нет.",
      {
        env: makeEnv({ ANTHROPIC_API_KEY: "sk-ant-test" }),
        fetchImpl: fetchMock,
      },
    );

    expect(result.meta.provider).toBe("anthropic");
    expect(result.data.tasks).toEqual([]);

    const [calledUrl, calledInit] = fetchMock.mock.calls[0]!;
    expect(calledUrl).toBe("https://api.anthropic.com/v1/messages");
    const parsedBody = JSON.parse(calledInit?.body as string);
    expect(parsedBody.tool_choice).toEqual({
      type: "tool",
      name: "submit_meeting_summary",
    });
  });

  it("calls DeepSeek API with json_object and disabled thinking block for V4", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          choices: [
            {
              finish_reason: "stop",
              message: {
                content: JSON.stringify({
                  summary: "Согласовали план интеграции.",
                  tasks: [
                    {
                      description: "выгрузить тестовые данные",
                      assignee: "Марина",
                      deadline: "завтра до 15:00",
                    },
                  ],
                }),
              },
            },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );

    const result = await summarizeMeetingTranscript(
      "Марина выгрузит тестовые данные завтра до 15:00.",
      {
        env: makeEnv({ DEEPSEEK_API_KEY: "sk-ds-test" }),
        fetchImpl: fetchMock,
      },
    );

    expect(result.meta.provider).toBe("deepseek");
    expect(result.data.tasks[0]?.deadline).toBe("завтра до 15:00");

    const [calledUrl, calledInit] = fetchMock.mock.calls[0]!;
    expect(calledUrl).toBe("https://api.deepseek.com/chat/completions");
    const parsedBody = JSON.parse(calledInit?.body as string);
    expect(parsedBody.response_format).toEqual({ type: "json_object" });
    expect(parsedBody.thinking).toEqual({ type: "disabled" });
  });

  it("calls Google Gemini generateContent with responseSchema and skips thought parts", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          candidates: [
            {
              finishReason: "STOP",
              content: {
                parts: [
                  {
                    thought: true,
                    text: "Internal reasoning trace...",
                  },
                  {
                    text: JSON.stringify({
                      summary: "Команда утвердила релиз на пятницу.",
                      tasks: [
                        {
                          description: "подготовить макет",
                          assignee: "Аня",
                          deadline: null,
                        },
                      ],
                    }),
                  },
                ],
              },
            },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );

    const result = await summarizeMeetingTranscript(
      "Релиз в пятницу. Аня подготовит макет.",
      {
        env: makeEnv({ GEMINI_API_KEY: "AIza-gemini-key" }),
        fetchImpl: fetchMock,
      },
    );

    expect(result.meta.provider).toBe("gemini");
    expect(result.data.summary).toBe("Команда утвердила релиз на пятницу.");
    expect(result.data.tasks).toEqual([
      { description: "подготовить макет", assignee: "Аня", deadline: null },
    ]);

    const [calledUrl, calledInit] = fetchMock.mock.calls[0]!;
    expect(calledUrl).toBe(
      "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.1-flash-lite:generateContent",
    );
    const headers = calledInit?.headers as Record<string, string>;
    expect(headers["x-goog-api-key"]).toBe("AIza-gemini-key");
    const parsedBody = JSON.parse(calledInit?.body as string);
    expect(parsedBody.generationConfig.responseMimeType).toBe(
      "application/json",
    );
    expect(parsedBody.generationConfig.responseSchema.type).toBe("OBJECT");
  });

  it("maps upstream HTTP 401 and 500 errors to typed AppError instances", async () => {
    const unauthorizedFetch = vi.fn<typeof fetch>().mockResolvedValueOnce(
      new Response(JSON.stringify({ error: { message: "Invalid API key" } }), {
        status: 401,
      }),
    );

    await expect(
      summarizeMeetingTranscript("Текст встречи", {
        env: makeEnv({ OPENAI_API_KEY: "bad-key" }),
        fetchImpl: unauthorizedFetch,
      }),
    ).rejects.toMatchObject({
      code: "CONFIG_ERROR",
      status: 503,
    });

    const serverErrorFetch = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response("Bad Gateway", { status: 502 }));

    await expect(
      summarizeMeetingTranscript("Текст встречи", {
        env: makeEnv({ OPENAI_API_KEY: "sk-ok" }),
        fetchImpl: serverErrorFetch,
      }),
    ).rejects.toMatchObject({
      code: "UPSTREAM_ERROR",
      status: 502,
    });
  });
});
