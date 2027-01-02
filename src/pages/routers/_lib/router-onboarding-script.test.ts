import { describe, expect, it } from "vitest";
import { buildRouterOnboardingScript, type RouterScriptInfo } from "./router-onboarding-script.ts";

const BASE: RouterScriptInfo = {
  name: "Tower",
  nasIdentifier: "tower",
  tunnelIp: "10.200.0.2",
  tunnelPrefix: "24",
  serverTunnelIp: "10.200.0.1",
  serverPublicKey: `${"S".repeat(43)}=`,
  endpointHost: "vpn.example.com",
  wireguardPort: 51820,
  radiusSecret: "secret123",
  pppoe: { interface: "ether2", network: "10.100.0.0/16" },
  hotspot: null,
  onboardingToken: "t".repeat(64),
  siteUrl: "https://example.convex.site",
};

describe("buildRouterOnboardingScript", () => {
  it("configures tunnel, RADIUS, PPPoE and registration", () => {
    const script = buildRouterOnboardingScript(BASE);
    expect(script).toContain("/ip address add address=10.200.0.2/24 interface=wg-billing");
    expect(script).toContain("/radius add address=10.200.0.1 secret=\"secret123\" service=ppp ");
    expect(script).toContain("/ip pool add name=billing-pppoe-pool ranges=10.100.0.2-10.100.255.254");
    expect(script).toContain("https://example.convex.site/api/routers/register");
    expect(script).toContain(`Bearer ${"t".repeat(64)}`);
    expect(script).toContain(":onerror fetchError in={");
    expect(script).toContain(':put ("Registration failed: " . $fetchError)');
    expect(script).not.toContain("The script may have been used already");
    expect(script).not.toContain("billing-hotspot");
  });

  it("adds hotspot only when enabled", () => {
    const script = buildRouterOnboardingScript({
      ...BASE,
      pppoe: null,
      hotspot: { interface: "ether3", network: "10.110.0.0/24" },
    });
    expect(script).toContain("service=hotspot ");
    expect(script).toContain("/ip hotspot add name=billing-hotspot interface=ether3");
    expect(script).not.toContain("pppoe-server");
  });

  it("sanitizes the free-text router name", () => {
    const script = buildRouterOnboardingScript({ ...BASE, name: "Evil\"\n/system reset" });
    expect(script).not.toContain("\n/system reset");
    expect(script.split("\n")[0]).toBe("# Billing onboarding for \"Evilsystem reset\" (RouterOS v7+)");
  });
});
