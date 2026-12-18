import { type LlmProviderName, LlmProviderNameSchema } from "../contracts";
import { AppError } from "../errors";

export interface ResolvedLlmConfig {
  provider: LlmProviderName;
  apiKey: string;
  model: string;
  baseUrl: string;
  timeoutMs: number;
}

const DEFAULT_CONFIG: Record<
  LlmProviderName,
  { model: string; baseUrl: string }
> = {
  openai: {
    model: "gpt-6.2-sol",
    baseUrl: "https://api.openai.com/v1",
  },
  anthropic: {
    model: "claude-sonnet-5-5",
    baseUrl: "https://api.anthropic.com/v1",
  },
  deepseek: {
    model: "deepseek-v4-pro",
    baseUrl: "https://api.deepseek.com",
  },
  gemini: {
    model: "gemini-3.1-flash-lite",
    baseUrl: "https://generativelanguage.googleapis.com/v1beta",
  },
};

const DEFAULT_TIMEOUT_MS = 45_000;
const MIN_TIMEOUT_MS = 3_000;
const MAX_TIMEOUT_MS = 120_000;

function readNonEmpty(value: string | undefined): string | undefined {
  const trimmed = value?.trim();
  return trimmed && trimmed.length > 0 ? trimmed : undefined;
}

function resolveTimeoutMs(raw: string | undefined): number {
  const value = readNonEmpty(raw);
  if (!value) {
    return DEFAULT_TIMEOUT_MS;
  }

  const parsed = Number.parseInt(value, 10);
  if (!Number.isFinite(parsed)) {
    return DEFAULT_TIMEOUT_MS;
  }

  return Math.min(Math.max(parsed, MIN_TIMEOUT_MS), MAX_TIMEOUT_MS);
}

function getApiKeyForProvider(
  provider: LlmProviderName,
  env: NodeJS.ProcessEnv,
): string | undefined {
  switch (provider) {
    case "openai":
      return readNonEmpty(env.OPENAI_API_KEY);
    case "anthropic":
      return readNonEmpty(env.ANTHROPIC_API_KEY);
    case "deepseek":
      return readNonEmpty(env.DEEPSEEK_API_KEY);
    case "gemini":
      return (
        readNonEmpty(env.GEMINI_API_KEY) ?? readNonEmpty(env.GOOGLE_API_KEY)
      );
  }
}

function getModelOverride(
  provider: LlmProviderName,
  env: NodeJS.ProcessEnv,
): string | undefined {
  const generic = readNonEmpty(env.LLM_MODEL);
  if (generic) {
    return generic;
  }

  switch (provider) {
    case "openai":
      return readNonEmpty(env.OPENAI_MODEL);
    case "anthropic":
      return readNonEmpty(env.ANTHROPIC_MODEL);
    case "deepseek":
      return readNonEmpty(env.DEEPSEEK_MODEL);
    case "gemini":
      return readNonEmpty(env.GEMINI_MODEL);
  }
}

function getBaseUrlOverride(
  provider: LlmProviderName,
  env: NodeJS.ProcessEnv,
): string | undefined {
  const generic = readNonEmpty(env.LLM_BASE_URL);
  if (generic) {
    return generic;
  }

  switch (provider) {
    case "openai":
      return readNonEmpty(env.OPENAI_BASE_URL);
    case "anthropic":
      return readNonEmpty(env.ANTHROPIC_BASE_URL);
    case "deepseek":
      return readNonEmpty(env.DEEPSEEK_BASE_URL);
    case "gemini":
      return readNonEmpty(env.GEMINI_BASE_URL);
  }
}

export function resolveLlmConfig(
  env: NodeJS.ProcessEnv = process.env,
): ResolvedLlmConfig {
  const explicitProviderRaw = readNonEmpty(env.LLM_PROVIDER)?.toLowerCase();

  let provider: LlmProviderName | undefined;

  if (explicitProviderRaw) {
    const parsed = LlmProviderNameSchema.safeParse(explicitProviderRaw);
    if (!parsed.success) {
      throw AppError.config(
        `Неподдерживаемое значение LLM_PROVIDER="${explicitProviderRaw}". Допустимые значения: openai, anthropic, deepseek, gemini.`,
      );
    }
    provider = parsed.data;
  } else if (readNonEmpty(env.OPENAI_API_KEY)) {
    provider = "openai";
  } else if (readNonEmpty(env.ANTHROPIC_API_KEY)) {
    provider = "anthropic";
  } else if (readNonEmpty(env.DEEPSEEK_API_KEY)) {
    provider = "deepseek";
  } else if (
    readNonEmpty(env.GEMINI_API_KEY) ||
    readNonEmpty(env.GOOGLE_API_KEY)
  ) {
    provider = "gemini";
  }

  if (!provider) {
    throw AppError.config(
      "Сервер не настроен: не задан API-ключ языковой модели. Укажите OPENAI_API_KEY, ANTHROPIC_API_KEY, DEEPSEEK_API_KEY или GEMINI_API_KEY в переменных окружения.",
    );
  }

  const apiKey = getApiKeyForProvider(provider, env);
  if (!apiKey) {
    const keyName = `${provider.toUpperCase()}_API_KEY`;
    throw AppError.config(
      `Выбран провайдер "${provider}", но переменная окружения ${keyName} не задана.`,
    );
  }

  const defaults = DEFAULT_CONFIG[provider];
  const model = getModelOverride(provider, env) ?? defaults.model;
  const baseUrl = (getBaseUrlOverride(provider, env) ?? defaults.baseUrl).replace(
    /\/+$/,
    "",
  );

  return {
    provider,
    apiKey,
    model,
    baseUrl,
    timeoutMs: resolveTimeoutMs(env.LLM_TIMEOUT_MS),
  };
}
