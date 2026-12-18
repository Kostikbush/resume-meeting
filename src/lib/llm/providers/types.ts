import type { ResolvedLlmConfig } from "../config";

export interface LlmCompletionInput {
  config: ResolvedLlmConfig;
  systemPrompt: string;
  userPrompt: string;
  signal: AbortSignal;
  fetchImpl: typeof fetch;
}

export interface LlmProviderAdapter {
  /**
   * Calls the upstream LLM API and returns either a raw JSON string
   * or an already-parsed JSON payload representing the meeting summary.
   */
  complete(input: LlmCompletionInput): Promise<unknown>;
}
