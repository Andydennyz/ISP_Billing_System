export type ServerStatus = "pending" | "online" | "degraded" | "offline";

type ServerHealth = {
  registeredAt?: string;
  lastSeen?: string;
  wireguardActive?: boolean;
  radiusActive?: boolean;
};

// The agent reports every 60s; 3 minutes tolerates a couple of missed reports.
const OFFLINE_AFTER_MS = 3 * 60 * 1000;

export function getServerStatus(server: ServerHealth, now: number): ServerStatus {
  if (!server.registeredAt || !server.lastSeen) return "pending";
  if (now - new Date(server.lastSeen).getTime() > OFFLINE_AFTER_MS) return "offline";
  if (server.wireguardActive === false || server.radiusActive === false) return "degraded";
  return "online";
}
