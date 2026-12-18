import type { ApiErrorCode, SummarizeErrorResponse } from "./contracts";

interface AppErrorOptions {
  code: ApiErrorCode;
  status: number;
  message: string;
  retryable: boolean;
  cause?: unknown;
}

export class AppError extends Error {
  public readonly code: ApiErrorCode;
  public readonly status: number;
  public readonly retryable: boolean;

  constructor(options: AppErrorOptions) {
    super(options.message, options.cause ? { cause: options.cause } : undefined);
    this.name = "AppError";
    this.code = options.code;
    this.status = options.status;
    this.retryable = options.retryable;
  }

  static validation(message: string): AppError {
    return new AppError({
      code: "VALIDATION_ERROR",
      status: 400,
      message,
      retryable: false,
    });
  }

  static payloadTooLarge(message: string): AppError {
    return new AppError({
      code: "PAYLOAD_TOO_LARGE",
      status: 413,
      message,
      retryable: false,
    });
  }

  static rateLimited(retryAfterSeconds?: number): AppError {
    const suffix =
      retryAfterSeconds && retryAfterSeconds > 0
        ? ` Повторите попытку через ${retryAfterSeconds} сек.`
        : " Подождите немного и попробуйте снова.";

    return new AppError({
      code: "RATE_LIMITED",
      status: 429,
      message: `Слишком много запросов за короткое время.${suffix}`,
      retryable: true,
    });
  }

  static config(message: string, cause?: unknown): AppError {
    return new AppError({
      code: "CONFIG_ERROR",
      status: 503,
      message,
      retryable: true,
      cause,
    });
  }

  static timeout(cause?: unknown): AppError {
    return new AppError({
      code: "UPSTREAM_TIMEOUT",
      status: 504,
      message:
        "Языковая модель не успела ответить вовремя. Попробуйте повторить запрос или сократить текст встречи.",
      retryable: true,
      cause,
    });
  }

  static upstream(message?: string, cause?: unknown): AppError {
    return new AppError({
      code: "UPSTREAM_ERROR",
      status: 502,
      message:
        message ??
        "Не удалось получить ответ от языковой модели. Попробуйте повторить запрос через несколько секунд.",
      retryable: true,
      cause,
    });
  }

  static invalidModelOutput(cause?: unknown): AppError {
    return new AppError({
      code: "INVALID_MODEL_OUTPUT",
      status: 502,
      message:
        "Языковая модель вернула некорректный формат ответа. Повторите запрос.",
      retryable: true,
      cause,
    });
  }
}

export function toErrorResponse(error: unknown): {
  status: number;
  body: SummarizeErrorResponse;
} {
  if (error instanceof AppError) {
    return {
      status: error.status,
      body: {
        ok: false,
        error: {
          code: error.code,
          message: error.message,
          retryable: error.retryable,
        },
      },
    };
  }

  return {
    status: 500,
    body: {
      ok: false,
      error: {
        code: "UPSTREAM_ERROR",
        message:
          "Произошла непредвиденная ошибка при обработке текста встречи. Попробуйте повторить запрос.",
        retryable: true,
      },
    },
  };
}
