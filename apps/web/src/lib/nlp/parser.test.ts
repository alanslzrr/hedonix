import { afterEach, describe, expect, it, vi } from "vitest";

import { getParserConfig } from "./config";
import { parseHouseDescription } from "./parser";

const TEST_ENV = { OPENAI_API_KEY: "test-key", HEDONIX_NLP_MODEL: "test-model" };

/** Answer with a value as JSON, or with a text as it is. */
function stubAnswer(answer: unknown) {
  const content = typeof answer === "string" ? answer : JSON.stringify(answer);
  const fetchMock = vi.fn(async (_url: string, _init: RequestInit) =>
    Response.json({
      id: "chat-1",
      created: 0,
      model: "test-model",
      choices: [
        { index: 0, message: { role: "assistant", content }, finish_reason: "stop" },
      ],
      usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
    }),
  );
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

function parse(description: string, env: Record<string, string> = TEST_ENV) {
  return parseHouseDescription({ description, requestId: "req-1", config: getParserConfig(env) });
}

describe("parseHouseDescription", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("returns normalized parsed fields with human confirmation required", async () => {
    stubAnswer({
      partial_fields: { BedroomAbvGr: 3, GarageCars: 2, "1stFlrSF": null, invented_feature: "ignored" },
      guessed_fields: ["GarageCars", "LotArea"],
      missing_fields: ["LotArea", "BedroomAbvGr"],
      field_confidence: { BedroomAbvGr: 0.95, GarageCars: 0.7, LotArea: 0.2 },
      clarification_questions: ["What is the lot size?"],
    });

    expect(await parse("Three bedrooms with a two-car garage.")).toMatchObject({
      ok: true,
      request_id: "req-1",
      model: "test-model",
      parsed_fields: { BedroomAbvGr: 3, GarageCars: 2 },
      guessed_fields: ["GarageCars"],
      missing_fields: ["LotArea"],
      field_confidence: { BedroomAbvGr: 0.95, GarageCars: 0.7 },
      clarification_questions: ["What is the lot size?"],
      needs_confirmation: true,
    });
  });

  it("sends a schema that names every field and category code", async () => {
    const fetchMock = stubAnswer({ partial_fields: {} });

    await parse("A house.");

    const body = JSON.parse(String(fetchMock.mock.calls[0]?.[1].body));
    expect(body).toMatchObject({ model: "test-model", seed: 53, store: false, temperature: 0, presence_penalty: 0 });
    expect(body.response_format).toMatchObject({ type: "json_schema", json_schema: { strict: false } });

    const fields = body.response_format.json_schema.schema.properties.partial_fields.properties;
    expect(Object.keys(fields)).toHaveLength(79);
    expect(fields.GrLivArea).toEqual({ anyOf: [{ type: "number", minimum: 0 }, { type: "null" }] });
    expect(fields.HouseStyle.anyOf[0].enum).toContain("SLvl");
    expect(body.messages[0].content).toContain("- GrLivArea: Above-grade living area; number");
  });

  it("allows an answer with every field and rejects one that was cut off", async () => {
    const fetchMock = stubAnswer({ partial_fields: { YearBuilt: 1990 } });
    await parse("Built in 1990.");
    expect(JSON.parse(String(fetchMock.mock.calls[0]?.[1].body)).max_tokens).toBe(3_000);

    stubAnswer('{"partial_fields": {"YearBuilt": 19');
    expect(await parse("Built in 1990.")).toMatchObject({ ok: false, error: { code: "parse_failed" } });
  });

  it("sends the configured sampling settings and leaves out the empty ones", async () => {
    const fetchMock = stubAnswer({ partial_fields: {} });

    await parse("A house.", { ...TEST_ENV, HEDONIX_NLP_TEMPERATURE: "0.4", HEDONIX_NLP_PRESENCE_PENALTY: "" });

    const body = JSON.parse(String(fetchMock.mock.calls[0]?.[1].body));
    expect(body.temperature).toBe(0.4);
    expect(body).not.toHaveProperty("presence_penalty");
  });

  it("uses the default for a sampling setting that is not a number in its range", () => {
    const config = getParserConfig({ HEDONIX_NLP_TEMPERATURE: "low", HEDONIX_NLP_PRESENCE_PENALTY: "9" });

    expect(config).toMatchObject({ temperature: 0, presencePenalty: 0 });
  });

  it("keeps the extracted fields when the other properties are wrong or missing", async () => {
    stubAnswer({
      partial_fields: { YearBuilt: 1990 },
      guessed_fields: ["LivingArea"],
      missing_fields: "GrLivArea",
      field_confidence: { YearBuilt: "high" },
    });

    expect(await parse("Built in 1990.")).toMatchObject({
      ok: true,
      parsed_fields: { YearBuilt: 1990 },
      guessed_fields: [],
      missing_fields: [],
      field_confidence: {},
      clarification_questions: [],
    });
  });

  it("reports an answer without fields as a failure", async () => {
    stubAnswer({ fields: { YearBuilt: 1990 } });

    expect(await parse("Built in 1990.")).toMatchObject({ ok: false, error: { code: "parse_failed" } });
  });

  it("turns provider failures into data instead of throwing", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("provider unavailable")));

    expect(await parse("Two bedrooms.")).toMatchObject({
      ok: false,
      request_id: "req-1",
      model: "test-model",
      error: { code: "parse_failed" },
      partial_fields: {},
      needs_manual_entry: true,
    });
  });

  it("falls back to manual entry when no provider is configured", async () => {
    const fetchMock = stubAnswer({ partial_fields: {} });

    expect(await parse("Two bedrooms.", {})).toMatchObject({ ok: false, needs_manual_entry: true });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("classifies aborts and timeouts separately", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new DOMException("aborted", "AbortError")));

    expect(await parse("Two bedrooms.")).toMatchObject({ ok: false, error: { code: "parse_timeout" } });
  });
});
