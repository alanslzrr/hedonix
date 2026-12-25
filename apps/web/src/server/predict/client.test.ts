import { afterEach, describe, expect, it, vi } from "vitest";

import { PredictClientError, predictUrl, predictWithFastApi } from "./client";

const apiPayload = {
  prediction: { value_usd: 250_000, currency: "USD" },
  explanation: {
    baseline_usd: 160_000,
    natural_language: "Estimated price: $250,000.",
    top_features: [{ feature: "OverallQual", shap_value: 0.3, contribution_usd: 45_000, direction: "up" }],
  },
  model: { name: "xgboost", version: "0.1.0", trained_at_utc: "2026-01-01T00:00:00Z" },
  input: { provided_fields: 1, completed_fields: 78 },
};

describe("predictUrl", () => {
  it("defaults to the local inference service", () => {
    expect(predictUrl("").href).toBe("http://localhost:8000/v1/predict");
  });

  it("uses the configured base URL with or without a trailing slash", () => {
    expect(predictUrl("http://api:8000").href).toBe("http://api:8000/v1/predict");
    expect(predictUrl("http://api:8000/").href).toBe("http://api:8000/v1/predict");
  });
});

describe("predictWithFastApi", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("forwards the request id and returns the validated payload", async () => {
    const fetchMock = vi.fn(async (_url: URL, _init: RequestInit) =>
      Response.json(apiPayload, { headers: { "x-request-id": "req-1" } }),
    );
    vi.stubGlobal("fetch", fetchMock);

    await expect(predictWithFastApi({ OverallQual: 8 }, "req-1")).resolves.toEqual({
      payload: apiPayload,
      apiRequestId: "req-1",
    });
    expect(fetchMock.mock.calls[0]?.[1].headers).toMatchObject({ "x-request-id": "req-1" });
  });

  it("names the fields that the service rejects", async () => {
    const detail = [{ type: "extra_forbidden", loc: ["body", "Rooms"], msg: "Extra inputs are not permitted" }];
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ detail }, { status: 422 })));

    await expect(predictWithFastApi({ OverallQual: 8 }, "req-3")).rejects.toMatchObject({
      code: "predict_failed",
      status: 422,
      message: "Rooms: Extra inputs are not permitted",
    } satisfies Partial<PredictClientError>);
  });

  it("reports an unreachable service as api_unavailable", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("fetch failed")));

    await expect(predictWithFastApi({ OverallQual: 8 }, "req-2")).rejects.toMatchObject({
      code: "api_unavailable",
    } satisfies Partial<PredictClientError>);
  });
});
