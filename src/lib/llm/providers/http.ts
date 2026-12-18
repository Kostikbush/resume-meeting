import { AppError } from "../../errors";

function isAbortOrTimeoutError(error: unknown): boolean {
  if (!(error instanceof Error)) {
    return false;
  }

  return (
    error.name === "AbortError" ||
    error.name === "TimeoutError" ||
    /aborted|timed?\s*out/i.test(error.message)
  );
}

async function readUpstreamErrorDetail(response: Response): Promise<string> {
  try {
    const raw = await response.text();
    if (!raw) {
      return "";
    }

    const parsed = JSON.parse(raw) as {
      error?: { message?: unknown } | string;
      message?: unknown;
    };

    if (typeof parsed.error === "string") {
      return parsed.error;
    }

    if (
      parsed.error &&
      typeof parsed.error === "object" &&
      typeof parsed.error.message === "string"
    ) {
      return parsed.error.message;
    }

    if (typeof parsed.message === "string") {
      return parsed.message;
    }

    return "";
  } catch {
    return "";
  }
}

export async function fetchProviderJson<T>(
  fetchImpl: typeof fetch,
  url: string,
  init: RequestInit,
  providerDisplayName: string,
): Promise<T> {
  let response: Response;

  try {
    response = await fetchImpl(url, init);
  } catch (error) {
    if (isAbortOrTimeoutError(error)) {
      throw AppError.timeout(error);
    }

    throw AppError.upstream(
      `Не удалось установить соединение с API ${providerDisplayName}. Проверьте подключение к сети.`,
      error,
    );
  }

  if (!response.ok) {
    const detail = await readUpstreamErrorDetail(response);

    if (
      response.status === 401 ||
      response.status === 403 ||
      (response.status === 400 && /api[\s_-]*key/i.test(detail))
    ) {
      throw AppError.config(
        `Ошибка авторизации в API ${providerDisplayName} (HTTP ${response.status}). Проверьте корректность API-ключа на сервере.`,
      );
    }

    if (response.status === 429) {
      throw AppError.upstream(
        `Сервис ${providerDisplayName} временно отклонил запрос из-за превышения лимита или квоты (HTTP 429). Подождите немного и попробуйте снова.`,
      );
    }

    if (response.status === 404) {
      throw AppError.config(
        `Модель или эндпоинт не найдены в API ${providerDisplayName} (HTTP 404). Проверьте переменную окружения LLM_MODEL / LLM_BASE_URL.`,
        detail,
      );
    }

    if (response.status >= 500) {
      throw AppError.upstream(
        `Сервис ${providerDisplayName} временно недоступен (HTTP ${response.status}). Попробуйте повторить запрос.`,
        detail,
      );
    }

    throw AppError.upstream(
      `API ${providerDisplayName} отклонил запрос (HTTP ${response.status}). Попробуйте повторить запрос или проверьте настройки модели.`,
      detail,
    );
  }

  try {
    return (await response.json()) as T;
  } catch (error) {
    throw AppError.invalidModelOutput(error);
  }
}
