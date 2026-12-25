import { afterEach, describe, expect, it, vi } from "vitest";

import { postJson } from "./post-json";

afterEach(() => vi.unstubAllGlobals());

describe("postJson", () => {
  it("returns the parsed body, including error responses", async () => {
    const fetchMock = vi.fn().mockResolvedValue(Response.json({ ok: false }, { status: 429 }));
    vi.stubGlobal("fetch", fetchMock);

    await expect(postJson("/api/parse", { description: "text" })).resolves.toEqual({ ok: false });
    expect(fetchMock.mock.calls[0]?.[1]?.body).toBe('{"description":"text"}');
  });

  it("returns null when the request fails or the body is not JSON", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));
    await expect(postJson("/api/parse", {})).resolves.toBeNull();

    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("<html>", { status: 502 })));
    await expect(postJson("/api/parse", {})).resolves.toBeNull();
  });
});
