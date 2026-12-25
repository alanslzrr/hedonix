import { generateText } from "ai";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  chatProviderOptions,
  createChatModel,
  getChatProviderConfig,
  isChatProviderConfigured,
} from "./provider";

describe("getChatProviderConfig", () => {
  it("keeps the default endpoint and model when only the provider key is set", () => {
    expect(getChatProviderConfig({ OPENAI_API_KEY: "key" })).toEqual({
      baseUrl: undefined,
      apiKey: "key",
      model: "gpt-5.4-mini",
      reasoningEffort: undefined,
    });
  });

  it("accepts a local endpoint without a key", () => {
    const config = getChatProviderConfig({
      HEDONIX_LLM_BASE_URL: "http://localhost:11434/v1/",
      HEDONIX_NLP_MODEL: "qwen3.5:9b",
      HEDONIX_LLM_REASONING_EFFORT: "none",
    });

    expect(config).toMatchObject({
      baseUrl: "http://localhost:11434/v1",
      model: "qwen3.5:9b",
      reasoningEffort: "none",
    });
    expect(isChatProviderConfigured(config)).toBe(true);
  });

  it("does not send the default provider key to a custom endpoint", () => {
    const env = { HEDONIX_LLM_BASE_URL: "http://localhost:11434/v1", OPENAI_API_KEY: "default-provider-key" };

    expect(getChatProviderConfig(env).apiKey).not.toBe("default-provider-key");
    expect(getChatProviderConfig({ ...env, HEDONIX_LLM_API_KEY: "endpoint-key" }).apiKey).toBe("endpoint-key");
  });

  it("reports the default endpoint as unconfigured without a key", () => {
    expect(isChatProviderConfigured(getChatProviderConfig({}))).toBe(false);
  });

  it("ignores an unknown reasoning effort", () => {
    expect(getChatProviderConfig({ HEDONIX_LLM_REASONING_EFFORT: "turbo" }).reasoningEffort).toBeUndefined();
  });
});

describe("createChatModel", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("sends chat completions to the configured base URL", async () => {
    const fetchMock = vi.fn(async (_url: string, _init: RequestInit) =>
      Response.json({
        id: "chat-1",
        created: 0,
        model: "qwen3.5:9b",
        choices: [{ index: 0, message: { role: "assistant", content: "ok" }, finish_reason: "stop" }],
        usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const config = getChatProviderConfig({
      HEDONIX_LLM_BASE_URL: "http://localhost:11434/v1",
      HEDONIX_NLP_MODEL: "qwen3.5:9b",
      HEDONIX_LLM_REASONING_EFFORT: "none",
    });

    const { text } = await generateText({
      model: createChatModel(config),
      prompt: "ping",
      providerOptions: chatProviderOptions(config),
    });

    expect(text).toBe("ok");
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe("http://localhost:11434/v1/chat/completions");
    expect(JSON.parse(String(init.body))).toMatchObject({ model: "qwen3.5:9b", reasoning_effort: "none" });
  });
});
