import { FileCheck2 } from "lucide-react";
import { MeetingSummarizer } from "@/components/meeting-summarizer";

export default function HomePage() {
  return (
    <div className="min-h-dvh flex flex-col">
      <header className="border-b border-[#E7E6E1] bg-white/80 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#18181B] text-white shadow-2xs">
              <FileCheck2 className="h-4 w-4" aria-hidden="true" />
            </div>
            <div>
              <h1 className="text-base font-semibold tracking-[-0.015em] text-[#161615]">
                Резюме встречи
              </h1>
              <p className="text-xs text-[#6E6D68]">
                Краткие итоги и задачи по текстовой расшифровке разговора
              </p>
            </div>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6 sm:py-8">
        <MeetingSummarizer />
      </main>

      <footer className="border-t border-[#EAE9E4] py-4">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 px-4 text-xs text-[#87857F] sm:px-6">
          <span>Анализатор расшифровок рабочих встреч</span>
          <span>Поддержка моделей OpenAI · Anthropic · DeepSeek · Gemini</span>
        </div>
      </footer>
    </div>
  );
}
