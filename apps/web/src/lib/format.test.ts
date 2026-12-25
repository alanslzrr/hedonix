import { describe, expect, it } from "vitest";

import { describeInputCoverage, describeInputSource, formatDateTime, summarizeHome } from "./format";

describe("describeInputCoverage", () => {
  it("states how many inputs were completed", () => {
    expect(describeInputCoverage({ provided_fields: 15, completed_fields: 64 })).toBe(
      "15 of 79 model inputs provided. The other 64 were completed from similar homes in the dataset.",
    );
  });

  it("omits the completion sentence for a full input", () => {
    expect(describeInputCoverage({ provided_fields: 79, completed_fields: 0 })).toBe(
      "79 of 79 model inputs provided.",
    );
  });
});

describe("formatDateTime", () => {
  it("uses the given time zone", () => {
    const value = "2026-01-15T23:30:00.000Z";

    expect(formatDateTime(value, "UTC")).toMatch(/^Jan 15, 2026, 11:30\sPM$/);
    expect(formatDateTime(value, "Asia/Tokyo")).toMatch(/^Jan 16, 2026, 8:30\sAM$/);
  });
});

describe("describeInputSource", () => {
  it("names the origin of the fields", () => {
    expect(describeInputSource("nlp")).toBe("Description");
    expect(describeInputSource("mixed")).toBe("Description, edited");
    expect(describeInputSource("manual")).toBe("Form");
  });
});

describe("summarizeHome", () => {
  it("lists the neighborhood, the living area and the build year", () => {
    expect(summarizeHome({ Neighborhood: "Gilbert", GrLivArea: 1720, YearBuilt: 2003 })).toBe(
      "Gilbert, 1,720 sq ft, built in 2003",
    );
  });

  it("omits the missing details", () => {
    expect(summarizeHome({ GrLivArea: 1720 })).toBe("1,720 sq ft");
    expect(summarizeHome({ BedroomAbvGr: 3 })).toBe("No main details");
  });
});
