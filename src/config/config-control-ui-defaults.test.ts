import { describe, expect, it } from "vitest";
import { OpenClawSchema } from "./zod-schema.js";

describe("gateway.controlUi.newSessionModelDefaults", () => {
  it.each(["last-used", "configured"])("accepts %s", (value) => {
    expect(
      OpenClawSchema.safeParse({ gateway: { controlUi: { newSessionModelDefaults: value } } })
        .success,
    ).toBe(true);
  });
  it("rejects unknown policies", () => {
    expect(
      OpenClawSchema.safeParse({ gateway: { controlUi: { newSessionModelDefaults: "locked" } } })
        .success,
    ).toBe(false);
  });
});

describe("gateway.controlUi.browserDefault", () => {
  it.each([
    ["panel", true],
    ["session", true],
    ["unknown", false],
  ] as const)("validates %s", (browserDefault, accepted) => {
    expect(OpenClawSchema.safeParse({ gateway: { controlUi: { browserDefault } } }).success).toBe(
      accepted,
    );
  });
});
