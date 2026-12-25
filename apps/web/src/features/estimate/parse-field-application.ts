import type { HouseFeatureName, HouseFieldValue } from "@/lib/housing/schema";

export function staleParsedFieldNamesToClear({
  previousAiFields,
  previousGuessedFields,
  nextFields,
  editedFields,
}: {
  previousAiFields: ReadonlySet<HouseFeatureName>;
  previousGuessedFields: ReadonlySet<HouseFeatureName>;
  nextFields: Partial<Record<HouseFeatureName, HouseFieldValue>>;
  editedFields: ReadonlySet<HouseFeatureName>;
}): HouseFeatureName[] {
  const nextFieldNames = new Set(Object.keys(nextFields) as HouseFeatureName[]);
  const previousModelFields = new Set<HouseFeatureName>([
    ...previousAiFields,
    ...previousGuessedFields,
  ]);

  return [...previousModelFields].filter((fieldName) => {
    return !nextFieldNames.has(fieldName) && !editedFields.has(fieldName);
  });
}
