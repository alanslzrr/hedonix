import { createOpenAI, type OpenAILanguageModelChatOptions } from "@ai-sdk/openai";

type ProviderEnv = Record<string, string | undefined>;

const REASONING_EFFORTS = ["none", "minimal", "low", "medium", "high", "xhigh"] as const;

type ReasoningEffort = (typeof REASONING_EFFORTS)[number];

export const DEFAULT_CHAT_MODEL = "gpt-5.4-mini";

export type ChatProviderConfig = {
  /** Undefined selects the provider's default endpoint. */
  baseUrl?: string;
  /** Local servers usually ignore the key, but the client requires a non-empty one. */
  apiKey?: string;
  model: string;
  reasoningEffort?: ReasoningEffort;
};

function reasoningEffortFrom(raw: string | undefined): ReasoningEffort | undefined {
  return REASONING_EFFORTS.find((effort) => effort === raw?.trim().toLowerCase());
}

export function getChatProviderConfig(env: ProviderEnv = process.env): ChatProviderConfig {
  const baseUrl = env.HEDONIX_LLM_BASE_URL?.trim().replace(/\/+$/, "") || undefined;

  return {
    baseUrl,
    // OPENAI_API_KEY is never sent to a custom endpoint.
    apiKey: baseUrl ? env.HEDONIX_LLM_API_KEY || "not-required" : env.OPENAI_API_KEY || undefined,
    model: env.HEDONIX_NLP_MODEL || DEFAULT_CHAT_MODEL,
    reasoningEffort: reasoningEffortFrom(env.HEDONIX_LLM_REASONING_EFFORT),
  };
}

/** A key is mandatory only for the default endpoint. */
export function isChatProviderConfigured(config: ChatProviderConfig): boolean {
  return Boolean(config.apiKey);
}

/** Chat Completions is the API that OpenAI-compatible servers implement. */
export function createChatModel(config: ChatProviderConfig) {
  return createOpenAI({ baseURL: config.baseUrl, apiKey: config.apiKey }).chat(config.model);
}

export function chatProviderOptions(config: ChatProviderConfig) {
  return {
    openai: {
      store: false,
      strictJsonSchema: false,
      ...(config.reasoningEffort ? { reasoningEffort: config.reasoningEffort } : {}),
    } satisfies OpenAILanguageModelChatOptions,
  };
}
