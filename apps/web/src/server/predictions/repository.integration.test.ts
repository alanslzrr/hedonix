import path from "node:path";

import { eq } from "drizzle-orm";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { getDb } from "@/server/db/client";
import { type NewPredictionRow, predictions } from "@/server/db/schema";

import { createPrediction, getPredictionForUser, listPredictionsForUser } from "./repository";

const testDatabaseUrl = process.env.TEST_DATABASE_URL;

function row(userId: string, idempotencyKey: string): NewPredictionRow {
  return {
    userId,
    idempotencyKey,
    inputJsonb: { OverallQual: 7 },
    inputSource: "manual",
    parseMetadataJsonb: null,
    predictedPriceUsdCents: 20_000_000,
    modelVersion: "0.1.0",
    apiRequestId: "request-1",
    resultJsonb: {
      prediction: { value_usd: 200_000, currency: "USD" },
      explanation: { baseline_usd: 160_000, natural_language: "Estimated price: $200,000.", top_features: [] },
      model: { name: "xgboost", version: "0.1.0", trained_at_utc: "2026-01-01T00:00:00Z" },
    },
    shapJsonb: [],
  };
}

/** Runs against a real PostgreSQL server; set TEST_DATABASE_URL to a disposable database. */
describe.skipIf(!testDatabaseUrl)("prediction repository on PostgreSQL", () => {
  const owner = `owner-${crypto.randomUUID()}`;
  const other = `other-${crypto.randomUUID()}`;

  beforeAll(async () => {
    process.env.DATABASE_URL = testDatabaseUrl;
    await migrate(getDb(), { migrationsFolder: path.join(process.cwd(), "drizzle") });
  });

  afterAll(async () => {
    await getDb().delete(predictions).where(eq(predictions.userId, owner));
    await getDb().$client.end();
  });

  it("stores one row per idempotency key", async () => {
    const first = await createPrediction(row(owner, "same-key"));
    const second = await createPrediction(row(owner, "same-key"));

    expect(first.replayed).toBe(false);
    expect(second.replayed).toBe(true);
    expect(second.row.id).toBe(first.row.id);
    expect(second.row.resultJsonb).toEqual(row(owner, "same-key").resultJsonb);
  });

  it("does not return the predictions of another user", async () => {
    const { row: saved } = await createPrediction(row(owner, "private-key"));

    await expect(getPredictionForUser(saved.id, owner)).resolves.toMatchObject({ id: saved.id });
    await expect(getPredictionForUser(saved.id, other)).resolves.toBeNull();
    await expect(listPredictionsForUser(other)).resolves.toEqual([]);
  });
});
