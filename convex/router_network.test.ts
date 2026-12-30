import { describe, expect, it } from "vitest";
import { allocateTunnelIp, networksOverlap, parseCustomerNetwork, slugifyIdentity } from "./router_network";

describe("parseCustomerNetwork", () => {
  it("parses a /16 with gateway and pool", () => {
    expect(parseCustomerNetwork("10.100.0.0/16")).toMatchObject({
      gateway: "10.100.0.1",
      rangeStart: "10.100.0.2",
      rangeEnd: "10.100.255.254",
    });
  });

  it("parses a /24", () => {
    expect(parseCustomerNetwork(" 10.110.5.0/24 ")?.rangeEnd).toBe("10.110.5.254");
  });

  it("rejects unsupported prefixes, host bits, and junk", () => {
    expect(parseCustomerNetwork("10.0.0.0/8")).toBeNull();
    expect(parseCustomerNetwork("10.100.1.0/16")).toBeNull();
    expect(parseCustomerNetwork("10.100.0.5/24")).toBeNull();
    expect(parseCustomerNetwork("10.300.0.0/24")).toBeNull();
    expect(parseCustomerNetwork("10.1.0.0/24;/system reset")).toBeNull();
  });
});

describe("networksOverlap", () => {
  it("detects containment and disjoint ranges", () => {
    expect(networksOverlap("10.100.0.0/16", "10.100.7.0/24")).toBe(true);
    expect(networksOverlap("10.100.0.0/16", "10.110.0.0/24")).toBe(false);
  });
});

describe("allocateTunnelIp", () => {
  it("skips the server address and used addresses", () => {
    expect(allocateTunnelIp("10.200.0.0/24", [])).toBe("10.200.0.2");
    expect(allocateTunnelIp("10.200.0.0/24", ["10.200.0.2/32", "10.200.0.3"])).toBe("10.200.0.4");
  });

  it("returns null when full or subnet invalid", () => {
    const all = Array.from({ length: 253 }, (_, i) => `10.200.0.${i + 2}`);
    expect(allocateTunnelIp("10.200.0.0/24", all)).toBeNull();
    expect(allocateTunnelIp("10.200.0.0/16", [])).toBeNull();
  });
});

describe("slugifyIdentity", () => {
  it("produces script-safe identities", () => {
    expect(slugifyIdentity("Westlands Tower #1")).toBe("westlands-tower-1");
    expect(slugifyIdentity("\"; /system reset")).toBe("system-reset");
    expect(slugifyIdentity("!!!")).toBe("router");
  });
});
