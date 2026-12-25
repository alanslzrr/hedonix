import { generateText, jsonSchema, NoObjectGeneratedError, Output } from "ai";

import {
  type HouseFeatureName,
  type HouseFieldValue,
  normalizeHouseFields,
  type ParserModelOutput,
  parserModelOutputSchema,
  parserResponseJsonSchema,
  uniqueFeatureNames,
} from "@/lib/housing/schema";

import type { ParserConfig } from "./config";
import { logParseEvent } from "./logging";
import { buildParserSystemPrompt, buildParserUserPrompt } from "./prompt";
import { chatProviderOptions, createChatModel, isChatProviderConfigured } from "./provider";
import type { ParseErrorCode, ParseResponse } from "./types";

type ParseDescriptionInput = {
  description: string;
  requestId: string;
  config: ParserConfig;
};

function latencySince(startedAt: number): number {
  return Math.round(performance.now() - startedAt);
}

function isTimeoutError(error: unknown): boolean {
  if (error instanceof DOMException && error.name === "AbortError") {
    return true;
  }
  if (error instanceof Error) {
    return /abort|timeout|timed out/i.test(`${error.name} ${error.message}`);
  }
  return false;
}

function errorMessage(error: unknown): string {
  if (NoObjectGeneratedError.isInstance(error)) {
    return "The language model did not return the fields in the expected format.";
  }
  if (error instanceof Error && error.message) {
    return error.message;
  }
  return "The parser could not extract structured fields from the description.";
}

const responseSchema = jsonSchema<ParserModelOutput>(parserResponseJsonSchema, {
  validate: (value) => {
    const parsed = parserModelOutputSchema.safeParse(value);
    return parsed.success ? { success: true, value: parsed.data } : { success: false, error: parsed.error };
  },
});

function filterConfidence(
  confidence: Record<string, unknown>,
  parsedFields: Partial<Record<HouseFeatureName, HouseFieldValue>>,
): Partial<Record<HouseFeatureName, number>> {
  const parsedNames = new Set(Object.keys(parsedFields));
  const filtered: Partial<Record<HouseFeatureName, number>> = {};

  for (const [name, value] of Object.entries(confidence)) {
    if (parsedNames.has(name) && typeof value === "number" && value >= 0 && value <= 1) {
      filtered[name] = value;
    }
  }

  return filtered;
}

function normalizeOutput(
  output: ParserModelOutput,
): Pick<
  Extract<ParseResponse, { ok: true }>,
  "parsed_fields" | "guessed_fields" | "missing_fields" | "field_confidence" | "clarification_questions"
> {
  const parsedFields = normalizeHouseFields(output.partial_fields);
  const parsedFieldNames = new Set(Object.keys(parsedFields));
  const guessedFields = uniqueFeatureNames(output.guessed_fields).filter((name) =>
    parsedFieldNames.has(name),
  );
  const missingFields = uniqueFeatureNames(output.missing_fields).filter(
    (name) => !parsedFieldNames.has(name),
  );

  return {
    parsed_fields: parsedFields,
    guessed_fields: guessedFields,
    missing_fields: missingFields,
    field_confidence: filterConfidence(output.field_confidence, parsedFields),
    clarification_questions: output.clarification_questions.slice(0, 5),
  };
}

function errorCode(error: unknown): ParseErrorCode {
  return isTimeoutError(error) ? "parse_timeout" : "parse_failed";
}

export async function parseHouseDescription({
  description,
  requestId,
  config,
}: ParseDescriptionInput): Promise<ParseResponse> {
  const startedAt = performance.now();
  const { model } = config.provider;

  try {
    if (!isChatProviderConfigured(config.provider)) {
      throw new Error("The description parser is not configured. Enter the fields manually.");
    }

    const { output } = await generateText({
      model: createChatModel(config.provider),
      system: buildParserSystemPrompt(),
      prompt: buildParserUserPrompt(description),
      output: Output.object({
        schema: responseSchema,
        name: "house_parse",
        description: "Structured Ames Housing fields extracted from natural language.",
      }),
      seed: config.seed,
      temperature: config.temperature,
      presencePenalty: config.presencePenalty,
      maxRetries: 0,
      maxOutputTokens: config.maxOutputTokens,
      providerOptions: chatProviderOptions(config.provider),
      timeout: { totalMs: config.timeoutMs },
    });

    const normalized = normalizeOutput(output);
    const latencyMs = latencySince(startedAt);

    logParseEvent({
      request_id: requestId,
      model,
      latency_ms: latencyMs,
      n_chars_in: description.length,
      n_fields_extracted: Object.keys(normalized.parsed_fields).length,
    });

    return {
      ok: true,
      request_id: requestId,
      model,
      ...normalized,
      needs_confirmation: true,
      latency_ms: latencyMs,
    };
  } catch (error) {
    const latencyMs = latencySince(startedAt);
    const code = errorCode(error);

    logParseEvent({
      request_id: requestId,
      model,
      latency_ms: latencyMs,
      n_chars_in: description.length,
      n_fields_extracted: 0,
      error: code,
    });

    return {
      ok: false,
      request_id: requestId,
      model,
      error: {
        code,
        message: errorMessage(error),
      },
      partial_fields: {},
      needs_manual_entry: true,
      latency_ms: latencyMs,
    };
  }
}
