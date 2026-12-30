import { describe, expect, it } from "vitest";
import { buildConnectionChecklist, getRouterConnection } from "./router-health.ts";

const NOW = Date.parse("2026-12-21T12:00:00Z");
const ago = (minutes: number) => new Date(NOW - minutes * 60_000).toISOString();

describe("getRouterConnection", () => {
  it("follows the onboarding lifecycle", () => {
    expect(getRouterConnection({ serverId: "s", status: "unknown" }, NOW)).toBe("waiting");
    expect(getRouterConnection({ serverId: "s", registeredAt: ago(1), status: "unknown" }, NOW)).toBe("connecting");
    expect(getRouterConnection({ serverId: "s", registeredAt: ago(9), handshakeAt: ago(1), status: "online" }, NOW)).toBe("online");
    expect(getRouterConnection({ serverId: "s", registeredAt: ago(9), handshakeAt: ago(10), status: "online" }, NOW)).toBe("offline");
  });

  it("uses the stored status for manually added routers", () => {
    expect(getRouterConnection({ status: "online" }, NOW)).toBe("online");
  });
});

describe("buildConnectionChecklist", () => {
  const states = (input: Parameters<typeof buildConnectionChecklist>[0]) =>
    buildConnectionChecklist(input, NOW).map((item) => item.state);

  it("is all done for a healthy router", () => {
    expect(
      states({ registeredAt: ago(9), serverOnline: true, peerInstalled: true, handshakeAt: ago(1), lastRadiusAt: ago(2) }),
    ).toEqual(["done", "done", "done", "done", "done"]);
  });

  it("flags a dropped tunnel and an offline server", () => {
    expect(
      states({ registeredAt: ago(90), serverOnline: false, peerInstalled: true, handshakeAt: ago(60), lastRadiusAt: null }),
    ).toEqual(["done", "failed", "done", "failed", "pending"]);
  });

  it("waits on a fresh router", () => {
    expect(
      states({ registeredAt: null, serverOnline: true, peerInstalled: null, handshakeAt: null, lastRadiusAt: null }),
    ).toEqual(["pending", "done", "pending", "pending", "pending"]);
  });
});
