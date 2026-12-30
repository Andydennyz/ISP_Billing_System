// Turns heartbeat timestamps into live connection states for the dashboard.

export type RouterConnection = "waiting" | "connecting" | "online" | "offline" | "unknown";

type RouterHealth = {
  serverId?: string;
  registeredAt?: string | null;
  handshakeAt?: string | null;
  status: "online" | "offline" | "unknown";
};

// Handshakes refresh about every 2 minutes and the server reports once a minute.
const TUNNEL_FRESH_MS = 4 * 60 * 1000;

export function isTunnelFresh(handshakeAt: string | null | undefined, now: number): boolean {
  return !!handshakeAt && now - new Date(handshakeAt).getTime() < TUNNEL_FRESH_MS;
}

export function getRouterConnection(router: RouterHealth, now: number): RouterConnection {
  // Manually added routers have no automatic reporting
  if (!router.serverId) return router.status;
  if (!router.registeredAt) return "waiting";
  if (!router.handshakeAt) return "connecting";
  return isTunnelFresh(router.handshakeAt, now) ? "online" : "offline";
}

export type CheckState = "done" | "pending" | "failed";

export type ChecklistItem = { id: string; label: string; state: CheckState; hint: string };

export type ChecklistInput = {
  registeredAt: string | null;
  serverOnline: boolean;
  peerInstalled: boolean | null;
  handshakeAt: string | null;
  lastRadiusAt: string | null;
};

/** Step-by-step verification of a router's onboarding, in the order things happen. */
export function buildConnectionChecklist(input: ChecklistInput, now: number): ChecklistItem[] {
  const registered = !!input.registeredAt;
  const tunnelUp = isTunnelFresh(input.handshakeAt, now);
  const tunnelWasUp = !!input.handshakeAt;

  return [
    {
      id: "registered",
      label: "Router ran the script and registered",
      state: registered ? "done" : "pending",
      hint: registered ? "The router sent its tunnel key." : "Paste the setup script into the router's terminal.",
    },
    {
      id: "server",
      label: "Network server is online",
      state: input.serverOnline ? "done" : "failed",
      hint: input.serverOnline
        ? "The server is reporting every minute."
        : "The server has not reported recently. Check that it is running.",
    },
    {
      id: "peer",
      label: "Server accepted the router",
      state: input.peerInstalled ? "done" : "pending",
      hint: input.peerInstalled
        ? "The router is on the server's tunnel list."
        : "Happens within a minute of registering. Re-run the server script if this never completes.",
    },
    {
      id: "tunnel",
      label: "Secure tunnel connected",
      state: tunnelUp ? "done" : tunnelWasUp ? "failed" : "pending",
      hint: tunnelUp
        ? "Encrypted link between router and server is live."
        : tunnelWasUp
          ? "The tunnel dropped. Check the router's internet and that the server port is open."
          : "Waiting for the router's first connection.",
    },
    {
      id: "radius",
      label: "Customer logins reach billing",
      state: input.lastRadiusAt ? "done" : "pending",
      hint: input.lastRadiusAt
        ? `Last login check ${new Date(input.lastRadiusAt).toLocaleString()}.`
        : "Completes the first time a customer connects to this router.",
    },
  ];
}
