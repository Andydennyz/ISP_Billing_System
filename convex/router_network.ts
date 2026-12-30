// Pure network helpers shared by the backend (validation) and the frontend
// (form hints and the MikroTik script builder).

export const INTERFACE_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{0,31}$/;
export const WG_KEY_PATTERN = /^[A-Za-z0-9+/]{43}=$/;

export type CustomerNetwork = {
  cidr: string;
  prefix: 16 | 24;
  network: string;
  gateway: string;
  rangeStart: string;
  rangeEnd: string;
};

function parseOctets(ip: string): number[] | null {
  const parts = ip.split(".");
  if (parts.length !== 4) return null;
  const octets = parts.map((p) => (/^\d{1,3}$/.test(p) ? Number(p) : NaN));
  return octets.every((o) => Number.isInteger(o) && o >= 0 && o <= 255) ? octets : null;
}

function toInt(octets: number[]): number {
  return ((octets[0] << 24) >>> 0) + (octets[1] << 16) + (octets[2] << 8) + octets[3];
}

/** Parses a customer network such as "10.100.0.0/16" or "10.110.0.0/24". */
export function parseCustomerNetwork(cidr: string): CustomerNetwork | null {
  const [ip, prefixText] = cidr.trim().split("/");
  const prefix = Number(prefixText);
  if (prefix !== 16 && prefix !== 24) return null;
  const o = parseOctets(ip ?? "");
  if (!o) return null;
  if (o[3] !== 0 || (prefix === 16 && o[2] !== 0)) return null;

  const base = `${o[0]}.${o[1]}`;
  if (prefix === 16) {
    return {
      cidr: `${base}.0.0/16`,
      prefix,
      network: `${base}.0.0`,
      gateway: `${base}.0.1`,
      rangeStart: `${base}.0.2`,
      rangeEnd: `${base}.255.254`,
    };
  }
  return {
    cidr: `${base}.${o[2]}.0/24`,
    prefix,
    network: `${base}.${o[2]}.0`,
    gateway: `${base}.${o[2]}.1`,
    rangeStart: `${base}.${o[2]}.2`,
    rangeEnd: `${base}.${o[2]}.254`,
  };
}

/** True when two IPv4 CIDR networks share any address. */
export function networksOverlap(a: string, b: string): boolean {
  const parse = (cidr: string) => {
    const [ip, prefixText] = cidr.split("/");
    const octets = parseOctets(ip ?? "");
    const prefix = Number(prefixText);
    if (!octets || !Number.isInteger(prefix) || prefix < 0 || prefix > 32) return null;
    return { value: toInt(octets), prefix };
  };
  const na = parse(a);
  const nb = parse(b);
  if (!na || !nb) return false;
  const prefix = Math.min(na.prefix, nb.prefix);
  const mask = prefix === 0 ? 0 : (0xffffffff << (32 - prefix)) >>> 0;
  return ((na.value & mask) >>> 0) === ((nb.value & mask) >>> 0);
}

/**
 * Picks the lowest free router address in a server's /24 tunnel subnet.
 * .1 is the server itself; routers get .2 to .254.
 */
export function allocateTunnelIp(subnet: string, usedIps: Iterable<string>): string | null {
  const match = /^(\d{1,3}\.\d{1,3}\.\d{1,3})\.0\/24$/.exec(subnet);
  if (!match) return null;
  const used = new Set(Array.from(usedIps, (ip) => ip.split("/")[0]));
  for (let host = 2; host <= 254; host++) {
    const candidate = `${match[1]}.${host}`;
    if (!used.has(candidate)) return candidate;
  }
  return null;
}

/** Turns a router name into a RouterOS identity / NAS-Identifier. */
export function slugifyIdentity(name: string): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
  return slug || "router";
}
