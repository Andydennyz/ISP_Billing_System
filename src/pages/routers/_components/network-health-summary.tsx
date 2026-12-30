import { useQuery } from "convex/react";
import type { Doc } from "@/convex/_generated/dataModel.d.ts";
import { api } from "@/convex/_generated/api.js";
import { Card, CardContent } from "@/components/ui/card.tsx";
import { Activity, AlertTriangle, Router as RouterIcon, Server } from "lucide-react";
import { cn } from "@/lib/utils.ts";
import { getRouterConnection } from "../_lib/router-health.ts";
import { getServerStatus } from "../_lib/server-status.ts";

type Tile = { label: string; value: string; detail: string; icon: typeof Server; alert?: boolean };

/** At-a-glance health of every network server and router. */
export default function NetworkHealthSummary({ routers, now }: { routers: Doc<"routers">[]; now: number }) {
  const servers = useQuery(api.servers.list, {});

  const serverStatuses = (servers ?? []).map((s) => getServerStatus(s, now));
  const serversOnline = serverStatuses.filter((s) => s === "online").length;
  const serversDown = serverStatuses.filter((s) => s === "offline" || s === "degraded").length;

  const connections = routers.map((r) => getRouterConnection(r, now));
  const routersOnline = connections.filter((c) => c === "online").length;
  const routersOffline = connections.filter((c) => c === "offline").length;
  const routersSettingUp = connections.filter((c) => c === "waiting" || c === "connecting").length;

  const tiles: Tile[] = [
    {
      label: "Servers online",
      value: servers === undefined ? "—" : `${serversOnline}/${serverStatuses.length}`,
      detail: serversDown ? `${serversDown} need attention` : "All reporting",
      icon: Server,
      alert: serversDown > 0,
    },
    {
      label: "Routers online",
      value: `${routersOnline}/${routers.length}`,
      detail: routersOffline ? `${routersOffline} offline` : "No tunnel drops",
      icon: RouterIcon,
      alert: routersOffline > 0,
    },
    {
      label: "Setting up",
      value: String(routersSettingUp),
      detail: routersSettingUp ? "Waiting for script or tunnel" : "Nothing pending",
      icon: Activity,
    },
  ];

  return (
    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
      {tiles.map((tile) => (
        <Card key={tile.label} className={cn("py-4 border-border/60", tile.alert && "border-destructive/40")}>
          <CardContent className="flex items-center gap-3 px-4">
            <div
              className={cn(
                "h-9 w-9 shrink-0 rounded-lg flex items-center justify-center border",
                tile.alert ? "bg-destructive/10 border-destructive/30" : "bg-primary/10 border-primary/20",
              )}
            >
              {tile.alert ? (
                <AlertTriangle className="w-4 h-4 text-destructive" />
              ) : (
                <tile.icon className="w-4 h-4 text-primary" />
              )}
            </div>
            <div className="min-w-0">
              <p className="text-xs text-muted-foreground">{tile.label}</p>
              <p className="text-lg font-semibold text-foreground leading-tight">{tile.value}</p>
              <p className={cn("text-[11px] truncate", tile.alert ? "text-destructive" : "text-muted-foreground")}>
                {tile.detail}
              </p>
            </div>
          </CardContent>
        </Card>
      ))}
    </div>
  );
}
