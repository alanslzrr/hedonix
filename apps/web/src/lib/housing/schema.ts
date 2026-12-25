import { z } from "zod";

import contractJson from "./house-schema.generated.json";

type FieldKind =
  | "numeric"
  | "temporal"
  | "quality_ordinal"
  | "numeric_ordinal"
  | "numeric_categorical"
  | "ordered_ordinal"
  | "nominal";

type FieldType = "number" | "integer" | "integer_or_string" | "string_enum" | "string";

type ContractFeature = {
  name: string;
  kind: FieldKind;
  type: FieldType;
  minimum: number | null;
  maximum: number | null;
  enum: string[] | null;
  options?: string[] | null;
};

type HouseSchemaContract = {
  version: number;
  source: string;
  feature_count: number;
  quality_levels: string[];
  features: ContractFeature[];
};

export type HouseFeatureName = (typeof HOUSE_FEATURES)[number];
export type HouseFieldValue = number | string;
export type HouseFields = Partial<Record<HouseFeatureName, HouseFieldValue | null | undefined>>;

export const houseSchemaContract = contractJson as HouseSchemaContract;

export const HOUSE_FEATURES = houseSchemaContract.features.map((feature) => feature.name);
export const HOUSE_FEATURE_COUNT = houseSchemaContract.feature_count;

function asNonEmptyStringTuple(values: readonly string[], label: string): [string, ...string[]] {
  if (values.length === 0) {
    throw new Error(`${label} must contain at least one value`);
  }
  return [...values] as [string, ...string[]];
}

function numberSchema(feature: ContractFeature, integer: boolean): z.ZodNumber {
  let schema = integer ? z.number().int() : z.number();

  if (feature.minimum !== null) {
    schema = schema.min(feature.minimum);
  }
  if (feature.maximum !== null) {
    schema = schema.max(feature.maximum);
  }

  return schema;
}

function categoryCodes(feature: ContractFeature): [string, ...string[]] {
  return asNonEmptyStringTuple(feature.options ?? [], `options of ${feature.name}`);
}

/** The same rules as the request model of the API, which rejects any other category code. */
function fieldValueSchema(feature: ContractFeature): z.ZodTypeAny {
  switch (feature.type) {
    case "number":
      return numberSchema(feature, false).nullable().optional();
    case "integer":
      return numberSchema(feature, true).nullable().optional();
    case "integer_or_string": {
      const codes = new Set<string>(categoryCodes(feature));
      return z
        .union([z.number().int(), z.string()])
        .refine((value) => codes.has(String(value)), { message: "Unknown category code." })
        .nullable()
        .optional();
    }
    case "string_enum":
    case "string":
      return z.enum(categoryCodes(feature)).nullable().optional();
  }
}

const houseFieldShape = Object.fromEntries(
  houseSchemaContract.features.map((feature) => [feature.name, fieldValueSchema(feature)]),
) as z.ZodRawShape;

export const houseFeatureNameSchema = z.enum(asNonEmptyStringTuple(HOUSE_FEATURES, "features"));

/** Unknown names are an error: an ignored field would return an estimate that does not use it. */
export const houseFieldsSchema = z.strictObject(houseFieldShape);

/** Describe the rejected fields of a request whose house fields are under `fields`. */
export function invalidFieldsMessage(error: z.ZodError): string | undefined {
  const names = error.issues.flatMap((issue) => {
    if (issue.path[0] !== "fields") {
      return [];
    }
    return issue.code === "unrecognized_keys" ? issue.keys : [String(issue.path[1] ?? "fields")];
  });
  return names.length > 0 ? `Unknown field or invalid value: ${[...new Set(names)].join(", ")}.` : undefined;
}

export const completeHouseFieldsSchema = houseFieldsSchema.refine(
  (fields) =>
    Object.values(fields).some(
      (value) => value !== null && value !== undefined && value !== "",
    ),
  { message: "At least one house feature is required." },
);

/**
 * Shape of the parser answer. Only the fields are required: a wrong name or value in
 * the remaining properties must not discard the extracted fields.
 */
export const parserModelOutputSchema = z.object({
  partial_fields: z.record(z.string(), z.unknown()),
  guessed_fields: z.array(z.string()).catch([]),
  missing_fields: z.array(z.string()).catch([]),
  field_confidence: z.record(z.string(), z.unknown()).catch({}),
  clarification_questions: z.array(z.string()).catch([]),
});

export type ParserModelOutput = z.infer<typeof parserModelOutputSchema>;

function fieldResponseSchema(feature: ContractFeature) {
  const codes = feature.options ?? feature.enum;
  const value = codes
    ? { type: "string" as const, enum: codes }
    : {
        type: feature.type === "integer" ? ("integer" as const) : ("number" as const),
        ...(feature.minimum === null ? {} : { minimum: feature.minimum }),
        ...(feature.maximum === null ? {} : { maximum: feature.maximum }),
      };

  return { anyOf: [value, { type: "null" as const }] };
}

const featureNameListSchema = { type: "array" as const, items: { type: "string" as const, enum: HOUSE_FEATURES } };

/**
 * JSON Schema sent to the model. It names every category code, so a server that enforces
 * the schema can only answer with values of the contract. Every field is required and
 * can be null: servers that enforce optional properties do so in schema order, and a
 * small model then skips fields that it has already passed.
 */
export const parserResponseJsonSchema = {
  type: "object" as const,
  properties: {
    partial_fields: {
      type: "object" as const,
      properties: Object.fromEntries(
        houseSchemaContract.features.map((feature) => [feature.name, fieldResponseSchema(feature)]),
      ),
      required: HOUSE_FEATURES,
      additionalProperties: false,
    },
    guessed_fields: featureNameListSchema,
    missing_fields: featureNameListSchema,
    field_confidence: {
      type: "object" as const,
      additionalProperties: { type: "number" as const, minimum: 0, maximum: 1 },
    },
    clarification_questions: { type: "array" as const, items: { type: "string" as const }, maxItems: 5 },
  },
  required: ["partial_fields", "guessed_fields", "missing_fields"],
  additionalProperties: false,
};

const CANONICAL_STRING_VALUES: Record<string, Record<string, string>> = {
  Neighborhood: {
    "bloomington heights": "Blmngtn",
    blmngtn: "Blmngtn",
    bluestem: "Blueste",
    blueste: "Blueste",
    briardale: "BrDale",
    brdale: "BrDale",
    brookside: "BrkSide",
    brkside: "BrkSide",
    "clear creek": "ClearCr",
    clearcr: "ClearCr",
    "college creek": "CollgCr",
    collgcr: "CollgCr",
    crawford: "Crawfor",
    crawfor: "Crawfor",
    edwards: "Edwards",
    gilbert: "Gilbert",
    "iowa dot and rail road": "IDOTRR",
    idotrr: "IDOTRR",
    "meadow village": "MeadowV",
    meadowv: "MeadowV",
    mitchell: "Mitchel",
    mitchel: "Mitchel",
    "north ames": "NAmes",
    names: "NAmes",
    "northridge heights": "NridgHt",
    nridght: "NridgHt",
    northridge: "NoRidge",
    noridge: "NoRidge",
    "northpark villa": "NPkVill",
    npkvill: "NPkVill",
    "northwest ames": "NWAmes",
    nwames: "NWAmes",
    "old town": "OldTown",
    oldtown: "OldTown",
    "south and west of iowa state university": "SWISU",
    "south west of iowa state university": "SWISU",
    swisu: "SWISU",
    sawyer: "Sawyer",
    "sawyer west": "SawyerW",
    sawyerw: "SawyerW",
    somerset: "Somerst",
    somerst: "Somerst",
    "stone brook": "StoneBr",
    stonebr: "StoneBr",
    timberland: "Timber",
    timber: "Timber",
    veenker: "Veenker",
  },
  GarageType: {
    "2 types": "2Types",
    "two types": "2Types",
    "more than one type": "2Types",
    "more than one type of garage": "2Types",
    "2types": "2Types",
    attached: "Attchd",
    attchd: "Attchd",
    basement: "Basment",
    basment: "Basment",
    "built in": "BuiltIn",
    "built-in": "BuiltIn",
    builtin: "BuiltIn",
    "car port": "CarPort",
    carport: "CarPort",
    detached: "Detchd",
    detchd: "Detchd",
    "no garage": "NA",
    none: "NA",
    na: "NA",
  },
};

/** Category codes of the training data, by feature and lower-case code. */
const CATEGORY_CODES = new Map(
  houseSchemaContract.features.flatMap((feature) =>
    feature.options
      ? [[feature.name, new Map(feature.options.map((option) => [option.toLowerCase(), option]))] as const]
      : [],
  ),
);

function canonicalizeStringValue(featureName: HouseFeatureName, value: string): string {
  const normalized = value.trim().toLowerCase().replace(/\s+/g, " ");
  return (
    CANONICAL_STRING_VALUES[featureName]?.[normalized] ?? CATEGORY_CODES.get(featureName)?.get(normalized) ?? value
  );
}

function coerceBooleanValue(value: HouseFieldValue | boolean): HouseFieldValue {
  if (typeof value !== "boolean") {
    return value;
  }
  return value ? "Y" : "N";
}

const NUMBER_FEATURES = new Set(
  houseSchemaContract.features
    .filter((feature) => feature.type === "number" || feature.type === "integer")
    .map((feature) => feature.name),
);

const NUMBER_TEXT = /^\d+(,\d{3})*(\.\d+)?$/;

function normalizeRawValue(featureName: HouseFeatureName, value: HouseFieldValue | boolean): HouseFieldValue {
  const coerced = coerceBooleanValue(value);
  if (typeof coerced !== "string") {
    return coerced;
  }
  const text = coerced.trim();
  if (NUMBER_FEATURES.has(featureName) && NUMBER_TEXT.test(text)) {
    return Number(text.replaceAll(",", ""));
  }
  return canonicalizeStringValue(featureName, text);
}

function validateHouseField(
  featureName: HouseFeatureName,
  value: unknown,
): HouseFieldValue | null {
  if ((typeof value !== "string" && typeof value !== "number" && typeof value !== "boolean") || value === "") {
    return null;
  }

  const parsed = houseFieldsSchema.pick({ [featureName]: true }).safeParse({
    [featureName]: normalizeRawValue(featureName, value),
  });
  if (!parsed.success) {
    return null;
  }

  const parsedValue = parsed.data[featureName];
  if (typeof parsedValue !== "string" && typeof parsedValue !== "number") {
    return null;
  }
  return parsedValue;
}

export function normalizeHouseFields(
  fields: Record<string, unknown>,
): Partial<Record<HouseFeatureName, HouseFieldValue>> {
  const normalized: Partial<Record<HouseFeatureName, HouseFieldValue>> = {};

  for (const featureName of HOUSE_FEATURES) {
    const value = validateHouseField(featureName, fields[featureName]);
    if (value !== null) {
      normalized[featureName] = value;
    }
  }

  return normalized;
}

const FEATURE_NAMES = new Set<string>(HOUSE_FEATURES);

/** Keep the known field names, once each. */
export function uniqueFeatureNames(names: readonly string[]): HouseFeatureName[] {
  return [...new Set(names)].filter((name): name is HouseFeatureName => FEATURE_NAMES.has(name));
}
