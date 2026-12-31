import { afterEach, describe, expect, it, vi } from "vitest";
import { decryptPppoePassword, encryptPppoePassword } from "./credential_crypto";
import { redactSensitiveJson, redactStoredSensitiveJson } from "./http_utils";

describe("PPPoE credential encryption", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("encrypts credentials at rest and decrypts them only with the configured key", async () => {
    vi.stubEnv("PPPOE_CREDENTIAL_KEY", "test-key-that-is-at-least-32-chars");
    const stored = await encryptPppoePassword("customer-password");

    expect(stored).not.toContain("customer-password");
    expect(stored).toMatch(/^enc:v1:/);
    await expect(decryptPppoePassword(stored)).resolves.toEqual({
      password: "customer-password",
      needsEncryption: false,
    });
  });

  it("recognizes legacy plaintext for the one-time migration", async () => {
    await expect(decryptPppoePassword("legacy-password")).resolves.toEqual({
      password: "legacy-password",
      needsEncryption: true,
    });
  });

  it("fails closed when the encryption key is too short", async () => {
    vi.stubEnv("PPPOE_CREDENTIAL_KEY", "short");
    await expect(encryptPppoePassword("customer-password")).rejects.toThrow(
      /at least 32 characters/,
    );
  });

  it("redacts credentials from new and historical log attributes", () => {
    expect(
      redactSensitiveJson({
        "User-Password": "request-secret",
        nested: { "control:Cleartext-Password": "reply-secret", value: "visible" },
      }),
    ).toBe(
      '{"User-Password":"[REDACTED]","nested":{"control:Cleartext-Password":"[REDACTED]","value":"visible"}}',
    );
    expect(
      redactStoredSensitiveJson('{"Cleartext-Password":"legacy-secret","rate":10}'),
    ).toBe('{"Cleartext-Password":"[REDACTED]","rate":10}');
    expect(redactStoredSensitiveJson("invalid legacy log")).toBe("[REDACTED]");
  });
});
