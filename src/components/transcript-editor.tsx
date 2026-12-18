"use client";

import {
  AlertCircle,
  CornerDownLeft,
  Eraser,
  Loader2,
  Sparkles,
  Square,
} from "lucide-react";
import type { FormEvent, KeyboardEvent, RefObject } from "react";
import { MAX_TRANSCRIPT_LENGTH } from "@/lib/contracts";
import {
  SAMPLE_TRANSCRIPTS,
  type SampleTranscript,
} from "@/lib/sample-transcripts";

export interface TranscriptEditorProps {
  transcript: string;
  validationError: string | null;
  isLoading: boolean;
  textareaRef: RefObject<HTMLTextAreaElement | null>;
  onChange: (value: string) => void;
  onSelectSample: (sample: SampleTranscript) => void;
  onClear: () => void;
  onSubmit: () => void;
  onCancel: () => void;
}

function countWords(text: string): number {
  const trimmed = text.trim();
  if (trimmed.length === 0) {
    return 0;
  }
  return trimmed.split(/\s+/).length;
}

export function TranscriptEditor({
  transcript,
  validationError,
  isLoading,
  textareaRef,
  onChange,
  onSelectSample,
  onClear,
  onSubmit,
  onCancel,
}: TranscriptEditorProps) {
  const charCount = transcript.length;
  const wordCount = countWords(transcript);
  const isOverLimit = charCount > MAX_TRANSCRIPT_LENGTH;
  const hasContent = transcript.length > 0;

  const handleFormSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!isLoading) {
      onSubmit();
    }
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
      event.preventDefault();
      if (!isLoading) {
        onSubmit();
      }
    }
  };

  return (
    <section
      aria-labelledby="editor-section-title"
      className="rounded-2xl border border-[#E5E4DF] bg-white shadow-[0_1px_2px_rgba(15,23,42,0.03),0_10px_28px_-14px_rgba(15,23,42,0.07)]"
    >
      <form onSubmit={handleFormSubmit} noValidate className="flex flex-col">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EFECE6] px-5 py-4 sm:px-6">
          <div>
            <h2
              id="editor-section-title"
              className="text-[15px] font-semibold tracking-[-0.01em] text-[#161615]"
            >
              Расшифровка встречи
            </h2>
            <p className="mt-0.5 text-[13px] text-[#6E6D68]">
              Вставьте сырой текст разговора или заметки созвона
            </p>
          </div>

          {hasContent && (
            <button
              type="button"
              onClick={onClear}
              disabled={isLoading}
              className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-[#6E6D68] transition-colors hover:bg-[#F3F2EE] hover:text-[#161615] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#18181B] disabled:pointer-events-none disabled:opacity-40"
            >
              <Eraser className="h-3.5 w-3.5" aria-hidden="true" />
              Очистить
            </button>
          )}
        </div>

        <div className="border-b border-[#F2F1EC] bg-[#FAF9F7] px-5 py-2.5 sm:px-6">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 text-xs font-medium text-[#787671]">
              Примеры:
            </span>
            {SAMPLE_TRANSCRIPTS.map((sample) => (
              <button
                key={sample.id}
                type="button"
                disabled={isLoading}
                title={sample.hint}
                onClick={() => onSelectSample(sample)}
                className="rounded-md border border-[#E5E4DF] bg-white px-2.5 py-1 text-xs font-medium text-[#3F3E3B] transition-all hover:border-[#C9C7C0] hover:bg-[#F5F4F0] hover:text-[#161615] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#18181B] disabled:pointer-events-none disabled:opacity-50"
              >
                {sample.label}
              </button>
            ))}
          </div>
        </div>

        <div className="p-5 sm:p-6">
          <label htmlFor="meeting-transcript" className="sr-only">
            Текст встречи
          </label>
          <textarea
            ref={textareaRef}
            id="meeting-transcript"
            name="transcript"
            value={transcript}
            disabled={isLoading}
            onChange={(event) => onChange(event.target.value)}
            onKeyDown={handleKeyDown}
            aria-invalid={validationError ? "true" : "false"}
            aria-describedby={
              validationError ? "transcript-validation-error" : undefined
            }
            placeholder="Например: Договорились выпустить первую версию в пятницу. Аня подготовит макет, Борис проверит форму..."
            className={`min-h-[280px] w-full resize-y rounded-xl border bg-[#FCFBF9] p-4 text-[15px] leading-[1.65] text-[#161615] placeholder:text-[#9B9992] transition-colors focus:bg-white focus:outline-none lg:min-h-[340px] ${
              validationError || isOverLimit
                ? "border-[#DC2626] ring-2 ring-[#DC2626]/15 focus:border-[#DC2626]"
                : "border-[#E3E2DC] focus:border-[#18181B] focus:ring-2 focus:ring-[#18181B]/10"
            } disabled:cursor-not-allowed disabled:bg-[#F5F4F1] disabled:text-[#6E6D68]`}
          />

          {validationError && (
            <div
              id="transcript-validation-error"
              role="alert"
              className="mt-3 flex items-start gap-2.5 rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-2.5 text-[13.5px] leading-snug text-[#991B1B]"
            >
              <AlertCircle
                className="mt-0.5 h-4 w-4 shrink-0 text-[#DC2626]"
                aria-hidden="true"
              />
              <span>{validationError}</span>
            </div>
          )}

          <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 text-xs text-[#787671] font-[family-name:var(--font-mono)] tabular-nums">
              <span className={isOverLimit ? "font-semibold text-[#DC2626]" : ""}>
                {charCount.toLocaleString("ru-RU")} /{" "}
                {MAX_TRANSCRIPT_LENGTH.toLocaleString("ru-RU")} симв.
              </span>
              <span aria-hidden="true" className="text-[#D4D3CD]">
                ·
              </span>
              <span>{wordCount.toLocaleString("ru-RU")} сл.</span>
            </div>

            <div className="flex items-center gap-2.5">
              {isLoading ? (
                <>
                  <button
                    type="button"
                    onClick={onCancel}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-[#E5E4DF] bg-white px-3.5 py-2.5 text-sm font-medium text-[#3F3E3B] transition-colors hover:bg-[#F5F4F0] hover:text-[#161615] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#18181B]"
                  >
                    <Square className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                    Отменить
                  </button>
                  <button
                    type="submit"
                    disabled
                    className="inline-flex items-center gap-2 rounded-xl bg-[#18181B] px-4 py-2.5 text-sm font-medium text-white opacity-80"
                  >
                    <Loader2
                      className="h-4 w-4 animate-spin"
                      aria-hidden="true"
                    />
                    Обработка…
                  </button>
                </>
              ) : (
                <button
                  type="submit"
                  className="inline-flex items-center gap-2 rounded-xl bg-[#18181B] px-4 py-2.5 text-sm font-medium text-white shadow-[0_1px_2px_rgba(0,0,0,0.12)] transition-all hover:bg-[#27272A] active:translate-y-[0.5px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#18181B]"
                >
                  <Sparkles className="h-4 w-4 text-[#E4E4E7]" aria-hidden="true" />
                  <span>Сформировать резюме</span>
                  <kbd
                    title="Горячая клавиша: Ctrl + Enter (или ⌘ + Enter)"
                    className="ml-1 hidden items-center gap-0.5 rounded bg-white/12 px-1.5 py-0.5 font-[family-name:var(--font-mono)] text-[11px] font-normal text-white/80 sm:inline-flex"
                  >
                    Ctrl
                    <CornerDownLeft className="h-2.5 w-2.5" aria-hidden="true" />
                  </kbd>
                </button>
              )}
            </div>
          </div>
        </div>
      </form>
    </section>
  );
}
