import { parseCustomerNetwork } from "@/convex/router_network.ts";

export type RouterScriptInfo = {
  name: string;
  nasIdentifier: string;
  tunnelIp: string;
  tunnelPrefix: string;
  serverTunnelIp: string;
  serverPublicKey: string;
  endpointHost: string;
  wireguardPort: number;
  radiusSecret: string;
  pppoe: { interface: string; network: string } | null;
  hotspot: { interface: string; network: string } | null;
  onboardingToken: string;
  siteUrl: string;
};

const DNS_SERVERS = "1.1.1.1,8.8.8.8";

// Every interpolated value is validated or generated server-side (slugs, hex
// secrets, base64 keys, CIDRs, interface names). Only the free-text router
// name is sanitized here, because it only appears in a comment.
function safeComment(text: string): string {
  return text.replace(/[^A-Za-z0-9 ._-]/g, "").slice(0, 60);
}

function wireguardSection(info: RouterScriptInfo): string {
  return `# -- 1. Identity and WireGuard tunnel (key is generated on this router) --
/system identity set name="${info.nasIdentifier}"
:if ([:len [/interface wireguard find name="wg-billing"]] = 0) do={
  /interface wireguard add name=wg-billing listen-port=13231 comment="Billing tunnel"
}
/interface wireguard peers remove [find interface="wg-billing"]
/interface wireguard peers add interface=wg-billing public-key="${info.serverPublicKey}" endpoint-address="${info.endpointHost}" endpoint-port=${info.wireguardPort} allowed-address=${info.serverTunnelIp}/32 persistent-keepalive=25s comment="Billing server"
/ip address remove [find interface="wg-billing"]
/ip address add address=${info.tunnelIp}/${info.tunnelPrefix} interface=wg-billing comment="Billing tunnel"
/ip firewall filter remove [find comment="Billing tunnel"]
:local firstRule [:pick [/ip firewall filter find] 0]
:if ([:len $firstRule] > 0) do={
  /ip firewall filter add chain=input in-interface=wg-billing action=accept comment="Billing tunnel" place-before=$firstRule
} else={
  /ip firewall filter add chain=input in-interface=wg-billing action=accept comment="Billing tunnel"
}`;
}

function radiusSection(info: RouterScriptInfo): string {
  const services = [info.pppoe ? "ppp" : null, info.hotspot ? "hotspot" : null].filter(Boolean).join(",");
  return `# -- 2. RADIUS through the tunnel --
/radius remove [find comment="Billing RADIUS"]
/radius add address=${info.serverTunnelIp} secret="${info.radiusSecret}" service=${services} src-address=${info.tunnelIp} timeout=3s comment="Billing RADIUS"
/radius incoming set accept=yes`;
}

function natRule(network: string, label: string, tunnelSubnetHint: string): string {
  return `/ip firewall nat remove [find comment="Billing ${label} NAT"]
/ip firewall nat add chain=srcnat src-address=${network} dst-address=!${tunnelSubnetHint} action=masquerade comment="Billing ${label} NAT"`;
}

function pppoeSection(info: RouterScriptInfo, tunnelSubnet: string): string {
  if (!info.pppoe) return "";
  const net = parseCustomerNetwork(info.pppoe.network);
  if (!net) throw new Error("Invalid PPPoE network");
  return `# -- 3. PPPoE server on ${info.pppoe.interface} --
/ppp aaa set use-radius=yes accounting=yes interim-update=5m
/interface pppoe-server server remove [find service-name="billing"]
/ppp profile remove [find name="billing-pppoe"]
/ip pool remove [find name="billing-pppoe-pool"]
/ip pool add name=billing-pppoe-pool ranges=${net.rangeStart}-${net.rangeEnd}
/ppp profile add name=billing-pppoe local-address=${net.gateway} remote-address=billing-pppoe-pool dns-server=${DNS_SERVERS} change-tcp-mss=yes only-one=yes
/interface pppoe-server server add interface=${info.pppoe.interface} service-name=billing default-profile=billing-pppoe authentication=pap,chap,mschap2 one-session-per-host=yes disabled=no
${natRule(net.cidr, "PPPoE", tunnelSubnet)}`;
}

function hotspotSection(info: RouterScriptInfo, tunnelSubnet: string): string {
  if (!info.hotspot) return "";
  const net = parseCustomerNetwork(info.hotspot.network);
  if (!net) throw new Error("Invalid Hotspot network");
  const iface = info.hotspot.interface;
  return `# -- 4. Hotspot on ${iface} --
/ip hotspot remove [find name="billing-hotspot"]
/ip hotspot profile remove [find name="billing-hotspot"]
/ip dhcp-server remove [find name="billing-hotspot"]
/ip dhcp-server network remove [find comment="Billing hotspot"]
/ip pool remove [find name="billing-hotspot-pool"]
/ip address remove [find comment="Billing hotspot"]
/ip address add address=${net.gateway}/${net.prefix} interface=${iface} comment="Billing hotspot"
/ip pool add name=billing-hotspot-pool ranges=${net.rangeStart}-${net.rangeEnd}
/ip dhcp-server network add address=${net.cidr} gateway=${net.gateway} dns-server=${net.gateway} comment="Billing hotspot"
/ip dhcp-server add name=billing-hotspot interface=${iface} address-pool=billing-hotspot-pool lease-time=1h disabled=no
/ip dns set allow-remote-requests=yes servers=${DNS_SERVERS}
/ip hotspot profile add name=billing-hotspot hotspot-address=${net.gateway} login-by=http-chap,http-pap use-radius=yes radius-accounting=yes radius-interim-update=5m
/ip hotspot add name=billing-hotspot interface=${iface} address-pool=billing-hotspot-pool profile=billing-hotspot disabled=no
${natRule(net.cidr, "hotspot", tunnelSubnet)}`;
}

function registerSection(info: RouterScriptInfo): string {
  return `# -- 5. Register with billing (one-time token) --
:local pubkey [/interface wireguard get [find name="wg-billing"] public-key]
:local model [/system resource get board-name]
:local body ("{\\"publicKey\\":\\"" . $pubkey . "\\",\\"model\\":\\"" . $model . "\\"}")
:do {
  /tool fetch url="${info.siteUrl}/api/routers/register" http-method=post http-header-field="Authorization: Bearer ${info.onboardingToken},Content-Type: application/json" http-data=$body output=none
  :put "Registered with billing. The tunnel comes up within about a minute."
} on-error={
  :put "Setup applied, but registration failed. The script may have been used already: get a new one from the billing dashboard and run it again."
}`;
}

/** Builds the single RouterOS v7 script an admin pastes into the MikroTik terminal. */
export function buildRouterOnboardingScript(info: RouterScriptInfo): string {
  const tunnelSubnet = `${info.serverTunnelIp.split(".").slice(0, 3).join(".")}.0/${info.tunnelPrefix}`;
  const sections = [
    wireguardSection(info),
    radiusSection(info),
    pppoeSection(info, tunnelSubnet),
    hotspotSection(info, tunnelSubnet),
    registerSection(info),
  ].filter(Boolean);

  // Wrapped in one block so local variables survive a terminal paste and any
  // failing command stops the script instead of leaving a half-applied setup.
  return `# Billing onboarding for "${safeComment(info.name)}" (RouterOS v7+)
# Paste everything into Winbox > New Terminal. Safe to re-run.
{
:put "Configuring ${info.nasIdentifier}..."

${sections.join("\n\n")}
}
`;
}
