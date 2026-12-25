import { type ChatProviderConfig, getChatProviderConfig } from "./provider";

export type ParserConfig = {
  provider: ChatProviderConfig;
  timeoutMs: number;
  maxInputChars: number;
  seed: number;
  /** Undefined: the setting is not sent and the provider applies its own default. */
  temperature?: number;
  presencePenalty?: number;
  maxOutputTokens: number;
  rateLimitRequests: number;
  rateLimitWindowMs: number;
};

type ParserEnv = Record<string, string | undefined>;

function readPositiveInteger(
  env: ParserEnv,
  key: string,
  fallback: number,
  minValue = 1,
): number {
  const raw = env[key];
  if (!raw) {
    return fallback;
  }

  const parsed = Number.parseInt(raw, 10);
  if (!Number.isFinite(parsed) || parsed < minValue) {
    return fallback;
  }

  return parsed;
}

/** An empty variable leaves the setting out, for providers that reject it. */
function readOptionalNumber(
  env: ParserEnv,
  key: string,
  fallback: number,
  minValue: number,
  maxValue: number,
): number | undefined {
  const raw = env[key]?.trim();
  if (raw === undefined) {
    return fallback;
  }
  if (raw === "") {
    return undefined;
  }

  const parsed = Number(raw);
  return parsed >= minValue && parsed <= maxValue ? parsed : fallback;
}

export function getParserConfig(env: ParserEnv = process.env): ParserConfig {
  return {
    provider: getChatProviderConfig(env),
    timeoutMs: readPositiveInteger(env, "HEDONIX_NLP_TIMEOUT_MS", 30_000, 500),
    maxInputChars: readPositiveInteger(env, "HEDONIX_NLP_MAX_INPUT_CHARS", 2_000),
    seed: readPositiveInteger(env, "HEDONIX_NLP_SEED", 53, 0),
    // The parser copies values from a text, so it does not benefit from random sampling.
    temperature: readOptionalNumber(env, "HEDONIX_NLP_TEMPERATURE", 0, 0, 2),
    presencePenalty: readOptionalNumber(env, "HEDONIX_NLP_PRESENCE_PENALTY", 0, -2, 2),
    // An answer that reaches the limit is cut off, so its JSON cannot be read.
    maxOutputTokens: readPositiveInteger(env, "HEDONIX_NLP_MAX_OUTPUT_TOKENS", 3_000),
    rateLimitRequests: readPositiveInteger(env, "HEDONIX_NLP_RATE_LIMIT_REQUESTS", 20),
    rateLimitWindowMs: readPositiveInteger(env, "HEDONIX_NLP_RATE_LIMIT_WINDOW_MS", 60_000, 1_000),
  };
}
