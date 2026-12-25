import { describe, expect, it } from "vitest";

import {
  HOUSE_FEATURE_COUNT,
  HOUSE_FEATURES,
  houseFieldsSchema,
  houseSchemaContract,
  normalizeHouseFields,
} from "./schema";

describe("house schema contract", () => {
  it("exposes the full Pydantic feature surface", () => {
    expect(HOUSE_FEATURE_COUNT).toBe(79);
    expect(HOUSE_FEATURES).toContain("1stFlrSF");
    expect(HOUSE_FEATURES).toContain("OverallQual");
    expect(HOUSE_FEATURES).toContain("Neighborhood");
  });

  it("keeps numeric and ordinal Pydantic constraints", () => {
    expect(() => houseFieldsSchema.parse({ OverallQual: 11 })).toThrow();
    expect(() => houseFieldsSchema.parse({ YearBuilt: 1700 })).toThrow();
    expect(() => houseFieldsSchema.parse({ ExterQual: "Bad" })).toThrow();

    expect(
      houseFieldsSchema.parse({
        OverallQual: 8,
        YearBuilt: 1995,
        ExterQual: "Gd",
        "1stFlrSF": 1200,
      }),
    ).toEqual({
      OverallQual: 8,
      YearBuilt: 1995,
      ExterQual: "Gd",
      "1stFlrSF": 1200,
    });
  });

  it("rejects unknown field names and category codes", () => {
    expect(houseFieldsSchema.safeParse({ GrLivArea: 1500, Rooms: 6 }).success).toBe(false);
    expect(houseFieldsSchema.safeParse({ Neighborhood: "Mars" }).success).toBe(false);
    expect(houseFieldsSchema.safeParse({ MSSubClass: 61 }).success).toBe(false);
    expect(houseFieldsSchema.safeParse({ MSSubClass: 60, YrSold: "2010", Neighborhood: "NAmes" }).success).toBe(true);
  });

  it("drops unknown fields, null values and values of another type", () => {
    expect(
      normalizeHouseFields({ BedroomAbvGr: 3, GarageCars: null, LotArea: { value: 1 }, invented_feature: "ignored" }),
    ).toEqual({ BedroomAbvGr: 3 });
  });

  it("reads numbers written as text", () => {
    expect(normalizeHouseFields({ GrLivArea: "1,850", YearBuilt: "1998", LotArea: "about 9,000" })).toEqual({
      GrLivArea: 1850,
      YearBuilt: 1998,
    });
  });

  it("canonicalizes common natural-language labels to Ames codes", () => {
    expect(
      normalizeHouseFields({
        Neighborhood: "North Ames",
        GarageType: "Attached",
        CentralAir: true,
      }),
    ).toEqual({
      Neighborhood: "NAmes",
      GarageType: "Attchd",
      CentralAir: "Y",
    });
  });

  it("matches category codes regardless of case and drops unknown ones", () => {
    expect(
      normalizeHouseFields({
        HouseStyle: "1story",
        Exterior1st: "Wd Sdng",
        BldgType: "Castle",
        MSSubClass: 60,
        YrSold: 2031,
        MasVnrType: "None",
      }),
    ).toEqual({
      HouseStyle: "1Story",
      Exterior1st: "Wd Sdng",
      MSSubClass: 60,
      MasVnrType: "None",
    });
  });

  it("offers an option for every absent feature", () => {
    const withAbsence = ["Alley", "GarageType", "MasVnrType", "MiscFeature"];

    for (const name of withAbsence) {
      const feature = houseSchemaContract.features.find((candidate) => candidate.name === name);
      expect(feature?.options).toContain("NA");
      expect(feature?.options).not.toContain("?");
    }
  });
});
