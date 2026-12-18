import { NextResponse } from "next/server";
import {
  type SummarizeApiResponse,
  SummarizeRequestSchema,
  TOO_LONG_TRANSCRIPT_MESSAGE,
} from "@/lib/contracts";
import { AppError, toErrorResponse } from "@/lib/errors";
import { summarizeMeetingTranscript } from "@/lib/llm/service";
import {
  extractClientIdentifier,
  summarizeRateLimiter,
} from "@/lib/rate-limit";

export const runtime = "nodejs";
export const maxDuration = 60;

const MAX_RAW_BODY_BYTES = 250_000;

export async function POST(
  request: Request,
): Promise<NextResponse<SummarizeApiResponse>> {
  const responseHeaders: Record<string, string> = {
    "Cache-Control": "no-store",
  };

  try {
    const contentType = request.headers.get("content-type") ?? "";
    if (!contentType.toLowerCase().includes("application/json")) {
      throw AppError.validation(
        "Ожидается заголовок Content-Type: application/json.",
      );
    }

    const contentLengthHeader = request.headers.get("content-length");
    if (contentLengthHeader) {
      const contentLength = Number.parseInt(contentLengthHeader, 10);
      if (Number.isFinite(contentLength) && contentLength > MAX_RAW_BODY_BYTES) {
        throw AppError.payloadTooLarge(TOO_LONG_TRANSCRIPT_MESSAGE);
      }
    }

    const clientId = extractClientIdentifier(request.headers);
    const rateLimit = summarizeRateLimiter.consume(clientId);
    if (!rateLimit.allowed) {
      responseHeaders["Retry-After"] = String(rateLimit.retryAfterSeconds);
      throw AppError.rateLimited(rateLimit.retryAfterSeconds);
    }

    const rawBody = await request.text();
    if (Buffer.byteLength(rawBody, "utf8") > MAX_RAW_BODY_BYTES) {
      throw AppError.payloadTooLarge(TOO_LONG_TRANSCRIPT_MESSAGE);
    }

    let parsedJson: unknown;
    try {
      parsedJson = JSON.parse(rawBody);
    } catch {
      throw AppError.validation("Некорректный формат JSON в теле запроса.");
    }

    const validated = SummarizeRequestSchema.safeParse(parsedJson);
    if (!validated.success) {
      const message =
        validated.error.issues[0]?.message ?? "Некорректные входные данные.";

      if (message === TOO_LONG_TRANSCRIPT_MESSAGE) {
        throw AppError.payloadTooLarge(message);
      }

      throw AppError.validation(message);
    }

    const result = await summarizeMeetingTranscript(validated.data.transcript, {
      signal: request.signal,
    });

    return NextResponse.json(
      {
        ok: true,
        data: result.data,
        meta: result.meta,
      },
      {
        status: 200,
        headers: responseHeaders,
      },
    );
  } catch (error) {
    const { status, body } = toErrorResponse(error);

    if (status >= 500) {
      console.error("[POST /api/summarize] Processing failed:", {
        code: body.error.code,
        status,
        message: error instanceof Error ? error.message : "Unknown error",
      });
    }

    return NextResponse.json(body, {
      status,
      headers: responseHeaders,
    });
  }
}
