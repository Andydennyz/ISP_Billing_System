import { useState } from "react";
import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { api } from "@/convex/_generated/api.js";
import type { Id } from "@/convex/_generated/dataModel.d.ts";
import { toast } from "sonner";
import { Button } from "@/components/ui/button.tsx";
import { Badge } from "@/components/ui/badge.tsx";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card.tsx";
import { Skeleton } from "@/components/ui/skeleton.tsx";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty.tsx";
import { Server, Plus, TerminalSquare, Trash2, KeyRound, ShieldCheck, Users } from "lucide-react";
import CreateServerDialog from "./create-server-dialog.tsx";
import ServerInstallDialog from "./server-install-dialog.tsx";
import useNow from "../_hooks/use-now.ts";
import { getServerStatus, type ServerStatus } from "../_lib/server-status.ts";

type ServerListItem = FunctionReturnType<typeof api.servers.list>[number];

const STATUS_STYLES: Record<ServerStatus, { label: string; className: string }> = {
  pending: { label: "Waiting for install", className: "bg-yellow-500/15 text-yellow-400 border-yellow-500/30" },
  online: { label: "Online", className: "bg-green-500/15 text-green-400 border-green-500/30" },
  degraded: { label: "Service down", className: "bg-orange-500/15 text-orange-400 border-orange-500/30" },
  offline: { label: "Offline", className: "bg-red-500/15 text-red-400 border-red-500/30" },
};

function ServiceDot({ label, active }: { label: string; active?: boolean }) {
  const color = active === undefined ? "bg-muted-foreground/40" : active ? "bg-green-400" : "bg-red-400";
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className={`h-2 w-2 rounded-full ${color}`} />
      {label}
    </span>
  );
}

function ServerCard({
  server,
  now,
  onShowScript,
  onDelete,
}: {
  server: ServerListItem;
  now: number;
  onShowScript: (id: Id<"network_servers">) => void;
  onDelete: (id: Id<"network_servers">) => void;
}) {
  const status = getServerStatus(server, now);
  const style = STATUS_STYLES[status];

  return (
    <Card className="border-border/60">
      <CardHeader className="pb-3">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-3 min-w-0">
            <div className="h-9 w-9 shrink-0 rounded-lg bg-primary/10 border border-primary/20 flex items-center justify-center">
              <Server className="w-4 h-4 text-primary" />
            </div>
            <div className="min-w-0">
              <CardTitle className="text-base truncate">{server.name}</CardTitle>
              <CardDescription className="text-xs truncate">
                {server.endpointHost}:{server.wireguardPort}
              </CardDescription>
            </div>
          </div>
          <Badge className={style.className}>{style.label}</Badge>
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
          <ServiceDot label="WireGuard" active={server.wireguardActive} />
          <ServiceDot label="FreeRADIUS" active={server.radiusActive} />
          <span className="inline-flex items-center gap-1.5">
            <Users className="w-3.5 h-3.5" />
            {server.connectedPeers ?? 0}/{server.peerCount ?? 0} routers connected
          </span>
        </div>

        <div className="grid grid-cols-2 gap-2 text-xs text-muted-foreground">
          <span className="inline-flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
            <span className="font-mono">{server.tunnelSubnet}</span>
          </span>
          {server.publicKey && (
            <span className="inline-flex items-center gap-1.5 min-w-0">
              <KeyRound className="w-3.5 h-3.5 shrink-0" />
              <span className="font-mono truncate">{server.publicKey}</span>
            </span>
          )}
        </div>

        {server.lastSeen && (
          <p className="text-[10px] text-muted-foreground">
            Last report: {new Date(server.lastSeen).toLocaleString()}
          </p>
        )}

        <div className="flex gap-2 pt-1">
          <Button size="sm" variant="secondary" className="cursor-pointer" onClick={() => onShowScript(server._id)}>
            <TerminalSquare className="w-4 h-4 mr-2" /> Install script
          </Button>
          <Button size="sm" variant="ghost" className="cursor-pointer text-destructive" onClick={() => onDelete(server._id)}>
            <Trash2 className="w-4 h-4" />
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

export default function ServersSection() {
  const servers = useQuery(api.servers.list, {});
  const removeServer = useMutation(api.servers.remove);
  const now = useNow();
  const [createOpen, setCreateOpen] = useState(false);
  const [scriptServerId, setScriptServerId] = useState<Id<"network_servers"> | null>(null);

  const handleDelete = async (id: Id<"network_servers">) => {
    if (!confirm("Delete this server? Routers using it will stop authenticating subscribers.")) return;
    try {
      await removeServer({ id });
      toast.success("Server deleted");
    } catch {
      toast.error("Failed to delete server");
    }
  };

  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-foreground">Network servers</h2>
          <p className="text-xs text-muted-foreground">Linux servers that run WireGuard and FreeRADIUS for your routers.</p>
        </div>
        <Button size="sm" className="cursor-pointer" onClick={() => setCreateOpen(true)}>
          <Plus className="w-4 h-4 mr-2" /> Create server
        </Button>
      </div>

      {servers === undefined ? (
        <Skeleton className="h-40 w-full" />
      ) : servers.length === 0 ? (
        <Empty>
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <Server />
            </EmptyMedia>
            <EmptyTitle>No network server yet</EmptyTitle>
            <EmptyDescription>
              Create a server to get a one-paste script that installs WireGuard and FreeRADIUS and links them to billing.
            </EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Button size="sm" className="cursor-pointer" onClick={() => setCreateOpen(true)}>
              <Plus className="w-4 h-4 mr-2" /> Create server
            </Button>
          </EmptyContent>
        </Empty>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {servers.map((server) => (
            <ServerCard
              key={server._id}
              server={server}
              now={now}
              onShowScript={setScriptServerId}
              onDelete={handleDelete}
            />
          ))}
        </div>
      )}

      <CreateServerDialog open={createOpen} onOpenChange={setCreateOpen} onCreated={setScriptServerId} />
      <ServerInstallDialog serverId={scriptServerId} onClose={() => setScriptServerId(null)} />
    </section>
  );
}
