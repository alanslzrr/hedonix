import { z } from "zod";

import type { HouseFields } from "@/lib/housing/schema";
import type { PredictionApiPayload } from "@/server/predict/types";

const DEFAULT_API_BASE_URL = "http://localhost:8000";

const featureContributionSchema = z.object({
  feature: z.string(),
  shap_value: z.number(),
  contribution_usd: z.number(),
  direction: z.enum(["up", "down"]),
});

const predictionApiPayloadSchema = z.object({
  prediction: z.object({
    value_usd: z.number(),
    currency: z.literal("USD"),
  }),
  explanation: z.object({
    baseline_usd: z.number(),
    natural_language: z.string(),
    top_features: z.array(featureContributionSchema),
  }),
  model: z.object({
    name: z.string(),
    version: z.string(),
    trained_at_utc: z.string(),
  }),
  input: z
    .object({
      provided_fields: z.number().int(),
      completed_fields: z.number().int(),
    })
    .optional(),
});

export function predictUrl(baseUrl = process.env.HEDONIX_API_BASE_URL): URL {
  return new URL("/v1/predict", baseUrl || DEFAULT_API_BASE_URL);
}

function timeoutMs(): number {
  const raw = Number.parseInt(process.env.HEDONIX_API_TIMEOUT_MS ?? "10000", 10);
  return Number.isFinite(raw) && raw > 0 ? raw : 10_000;
}

export class PredictClientError extends Error {
  constructor(
    message: string,
    readonly code: "predict_failed" | "predict_timeout" | "api_unavailable",
    readonly status?: number,
  ) {
    super(message);
    this.name = "PredictClientError";
  }
}

const validationErrorSchema = z.object({
  detail: z.array(z.object({ loc: z.array(z.union([z.string(), z.number()])), msg: z.string() })),
});

/** FastAPI answers with a text or, for a request that fails validation, a list of errors. */
function errorDetail(body: unknown): string {
  const validation = validationErrorSchema.safeParse(body);
  if (validation.success) {
    return validation.data.detail.map(({ loc, msg }) => `${loc.slice(1).join(".")}: ${msg}`).join("; ");
  }
  const text = z.object({ detail: z.string() }).safeParse(body);
  return text.success ? text.data.detail : "Prediction failed.";
}

export async function predictWithFastApi(
  fields: HouseFields,
  requestId: string,
): Promise<{ payload: PredictionApiPayload; apiRequestId: string }> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs());

  try {
    const response = await fetch(predictUrl(), {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-request-id": requestId,
      },
      body: JSON.stringify(fields),
      signal: controller.signal,
    });

    const apiRequestId = response.headers.get("x-request-id") || requestId;
    const body: unknown = await response.json().catch(() => null);

    if (!response.ok) {
      throw new PredictClientError(errorDetail(body), "predict_failed", response.status);
    }

    return {
      payload: predictionApiPayloadSchema.parse(body),
      apiRequestId,
    };
  } catch (error) {
    if (error instanceof PredictClientError) {
      throw error;
    }
    if (error instanceof DOMException && error.name === "AbortError") {
      throw new PredictClientError("FastAPI prediction timed out.", "predict_timeout");
    }
    if (error instanceof Error && /abort|timeout/i.test(`${error.name} ${error.message}`)) {
      throw new PredictClientError("FastAPI prediction timed out.", "predict_timeout");
    }
    throw new PredictClientError("FastAPI prediction service is unavailable.", "api_unavailable");
  } finally {
    clearTimeout(timeout);
  }
}
