import type { HouseFields } from "@/lib/housing/schema";
import type { PredictionInputSource } from "@/server/db/schema";
import type { PredictionApiPayload } from "@/server/predict/types";

const INPUT_SOURCE_LABELS: Record<PredictionInputSource, string> = {
  nlp: "Description",
  mixed: "Description, edited",
  manual: "Form",
};

export function formatUsd(value: number): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  }).format(value);
}

export function formatDateTime(value: Date | string, timeZone?: string): string {
  return new Intl.DateTimeFormat("en-US", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone,
  }).format(typeof value === "string" ? new Date(value) : value);
}

/** State which part of the model input came from the user. */
export function describeInputCoverage(input: NonNullable<PredictionApiPayload["input"]>): string {
  const total = input.provided_fields + input.completed_fields;
  const provided = `${input.provided_fields} of ${total} model inputs provided.`;

  return input.completed_fields > 0
    ? `${provided} The other ${input.completed_fields} were completed from similar homes in the dataset.`
    : provided;
}

/** Name the origin of the submitted fields. */
export function describeInputSource(source: PredictionInputSource): string {
  return INPUT_SOURCE_LABELS[source];
}

/** Identify a home by its neighborhood, living area and build year. */
export function summarizeHome(fields: HouseFields): string {
  const area = fields.GrLivArea;
  const parts = [
    fields.Neighborhood,
    typeof area === "number" ? `${area.toLocaleString("en-US")} sq ft` : undefined,
    fields.YearBuilt ? `built in ${fields.YearBuilt}` : undefined,
  ].filter(Boolean);

  return parts.length > 0 ? parts.join(", ") : "No main details";
}
