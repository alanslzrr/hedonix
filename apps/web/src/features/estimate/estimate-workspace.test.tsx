// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { ParseSuccessResponse } from "@/lib/nlp/types";
import type { PredictRouteResponse } from "@/server/predict/types";

import { EstimateWorkspace } from "./estimate-workspace";

const DESCRIPTION = "Two-story home in Gilbert from 2003, 1,720 square feet, 2 full baths and a 2-car garage.";

const PARSE_RESPONSE: ParseSuccessResponse = {
  ok: true,
  request_id: "parse-1",
  model: "test-model",
  parsed_fields: { Neighborhood: "Gilbert", YearBuilt: 2003, GrLivArea: 1720, FullBath: 2, GarageCars: 2 },
  guessed_fields: [],
  missing_fields: ["OverallQual"],
  field_confidence: {},
  clarification_questions: [],
  needs_confirmation: true,
  latency_ms: 1200,
};

const PREDICT_RESPONSE: PredictRouteResponse = {
  ok: true,
  saved: true,
  api_request_id: "predict-1",
  prediction_id: "prediction-1",
  created_at: "2026-01-15T10:00:00.000Z",
  prediction: { value_usd: 201_500, currency: "USD" },
  explanation: { baseline_usd: 170_000, natural_language: "The estimate is above the average home.", top_features: [] },
  model: { name: "test-model", version: "test", trained_at_utc: "2026-01-01T00:00:00Z" },
};

function mockApi(responses: Record<string, unknown>) {
  const fetchMock = vi.fn(async (url: string | URL | Request, _init?: RequestInit) => {
    const body = responses[String(url)];
    return new Response(JSON.stringify(body), { headers: { "content-type": "application/json" } });
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

function descriptionBox(): HTMLTextAreaElement {
  return screen.getByRole<HTMLTextAreaElement>("textbox", { name: "House description" });
}

async function submitDescription(text: string) {
  fireEvent.change(descriptionBox(), { target: { value: text } });
  fireEvent.click(screen.getByRole("button", { name: "Extract fields" }));
}

function yearBuilt(): HTMLInputElement {
  return screen.getByRole<HTMLInputElement>("spinbutton", { name: /^Year built/ });
}

function fullBaths(): HTMLInputElement {
  return screen.getByRole<HTMLInputElement>("spinbutton", { name: /^Full baths/ });
}

describe("EstimateWorkspace", () => {
  const scrollIntoView = vi.fn();

  beforeEach(() => {
    // jsdom has no layout.
    scrollIntoView.mockClear();
    Element.prototype.scrollIntoView = scrollIntoView;
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    vi.stubGlobal(
      "ResizeObserver",
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    );
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("keeps the submitted description next to the extracted fields", async () => {
    const fetchMock = mockApi({ "/api/parse": PARSE_RESPONSE });
    render(<EstimateWorkspace />);

    await submitDescription(DESCRIPTION);

    await waitFor(() => expect(yearBuilt().value).toBe("2003"));
    expect(JSON.parse(String(fetchMock.mock.calls[0][1]?.body))).toEqual({ description: DESCRIPTION });
    await waitFor(() => expect(screen.getByRole("button", { name: "Extract fields" })).toBeDefined());
    expect(descriptionBox().value).toBe(DESCRIPTION);
    expect(screen.getAllByText("Extracted")).toHaveLength(5);
    expect(screen.getByText(/5 extracted · enough information for an estimate/)).toBeDefined();
  });

  it("keeps the description when the extraction fails", async () => {
    mockApi({
      "/api/parse": {
        ok: false,
        request_id: "parse-2",
        partial_fields: {},
        error: { code: "timeout", message: "The model did not answer in time." },
      },
    });
    render(<EstimateWorkspace />);

    await submitDescription(DESCRIPTION);

    expect(await screen.findByText("The model did not answer in time.")).toBeDefined();
    expect(descriptionBox().value).toBe(DESCRIPTION);
  });

  it("marks only the corrected values as edited", async () => {
    mockApi({ "/api/parse": PARSE_RESPONSE });
    render(<EstimateWorkspace />);
    await submitDescription(DESCRIPTION);
    await waitFor(() => expect(yearBuilt().value).toBe("2003"));

    fireEvent.change(fullBaths(), { target: { value: "" } });
    fireEvent.change(yearBuilt(), { target: { value: "2004" } });

    await waitFor(() => expect(screen.getAllByText("Extracted")).toHaveLength(3));
    expect(screen.getAllByText("Edited")).toHaveLength(1);
  });

  it("replaces the values of the previous description except the edited ones", async () => {
    mockApi({ "/api/parse": PARSE_RESPONSE });
    render(<EstimateWorkspace />);
    await submitDescription(DESCRIPTION);
    await waitFor(() => expect(yearBuilt().value).toBe("2003"));
    fireEvent.change(fullBaths(), { target: { value: "" } });
    fireEvent.change(yearBuilt(), { target: { value: "2005" } });

    mockApi({ "/api/parse": { ...PARSE_RESPONSE, parsed_fields: { YearBuilt: 1990, FullBath: 1, GrLivArea: 1100 } } });
    await submitDescription("Built in 1990, 1,100 square feet and one full bath.");

    await waitFor(() => expect(fullBaths().value).toBe("1"));
    expect(yearBuilt().value).toBe("2005");
    expect(screen.getByRole<HTMLInputElement>("spinbutton", { name: /^Above-grade living area/ }).value).toBe("1100");
    expect(screen.getByRole<HTMLInputElement>("spinbutton", { name: /^Garage car capacity/ }).value).toBe("");
  });

  it("clears the description and the fields for a new estimate", async () => {
    const fetchMock = mockApi({ "/api/parse": PARSE_RESPONSE, "/api/predict": PREDICT_RESPONSE });
    render(<EstimateWorkspace />);
    await submitDescription(DESCRIPTION);
    await waitFor(() => expect(yearBuilt().value).toBe("2003"));

    fireEvent.click(screen.getByRole("button", { name: "Estimate price" }));
    expect(await screen.findByText("$201,500")).toBeDefined();
    expect(scrollIntoView).toHaveBeenCalledOnce();
    expect(JSON.parse(String(fetchMock.mock.calls[1][1]?.body))).toMatchObject({
      fields: PARSE_RESPONSE.parsed_fields,
      input_source: "nlp",
    });
    expect(descriptionBox().value).toBe(DESCRIPTION);

    fireEvent.click(screen.getByRole("button", { name: "Start new estimate" }));

    await waitFor(() => expect(descriptionBox().value).toBe(""));
    expect(yearBuilt().value).toBe("");
  });
});
