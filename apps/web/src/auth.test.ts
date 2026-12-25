import bcrypt from "bcryptjs";
import { afterEach, describe, expect, it } from "vitest";

import { authorizeDemoUser } from "./server/auth/credentials";

const ENV_KEYS = ["HEDONIX_AUTH_EMAIL", "HEDONIX_AUTH_PASSWORD_HASH", "HEDONIX_AUTH_DISPLAY_NAME"] as const;

describe("authorizeDemoUser", () => {
  afterEach(() => {
    for (const key of ENV_KEYS) {
      delete process.env[key];
    }
  });

  it("accepts the configured demo user", async () => {
    process.env.HEDONIX_AUTH_EMAIL = "demo@hedonix.local";
    process.env.HEDONIX_AUTH_DISPLAY_NAME = "Demo User";
    process.env.HEDONIX_AUTH_PASSWORD_HASH = await bcrypt.hash("correct-password", 4);

    await expect(
      authorizeDemoUser({
        email: "DEMO@hedonix.local",
        password: "correct-password",
      }),
    ).resolves.toMatchObject({
      id: "demo@hedonix.local",
      email: "demo@hedonix.local",
      name: "Demo User",
    });
  });

  it("rejects invalid credentials", async () => {
    process.env.HEDONIX_AUTH_EMAIL = "demo@hedonix.local";
    process.env.HEDONIX_AUTH_PASSWORD_HASH = await bcrypt.hash("correct-password", 4);

    await expect(
      authorizeDemoUser({
        email: "demo@hedonix.local",
        password: "wrong-password",
      }),
    ).resolves.toBeNull();
  });
});
