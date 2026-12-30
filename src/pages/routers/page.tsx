import { useState } from "react";
import { useQuery, useMutation } from "convex/react";
import { api } from "@/convex/_generated/api.js";
import { Authenticated, Unauthenticated } from "convex/react";
import { SignInButton } from "@/components/ui/signin.tsx";
import { Button } from "@/components/ui/button.tsx";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from "@/components/ui/card.tsx";
import { Badge } from "@/components/ui/badge.tsx";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu.tsx";
import { Skeleton } from "@/components/ui/skeleton.tsx";
import { Empty, EmptyHeader, EmptyMedia, EmptyTitle, EmptyDescription, EmptyContent } from "@/components/ui/empty.tsx";
import { toast } from "sonner";
import {
  Router as RouterIcon,
  Plus,
  MoreVertical,
  WifiOff,
  Wifi,
  FileText,
  Trash2,
  MapPin,
  Cpu,
  ShieldCheck,
  Activity,
  Signal,
  TerminalSquare,
  Link2,
} from "lucide-react";
import type { Doc, Id } from "@/convex/_generated/dataModel.d.ts";
import AddRouterDialog from "./_components/add-router-dialog.tsx";
import WireGuardConfigDialog from "./_components/wireguard-config-dialog.tsx";
import ServersSection from "./_components/servers-section.tsx";
import ConnectRouterDialog from "./_components/connect-router-dialog.tsx";
import RouterScriptDialog from "./_components/router-script-dialog.tsx";
import NetworkHealthSummary from "./_components/network-health-summary.tsx";
import useNow from "./_hooks/use-now.ts";
import { getRouterConnection, isTunnelFresh, type RouterConnection } from "./_lib/router-health.ts";
import { cn } from "@/lib/utils.ts";

const CONNECTION_BADGES: Record<RouterConnection, { label: string; className: string }> = {
  waiting: { label: "Waiting for script", className: "bg-yellow-500/15 text-yellow-600 dark:text-yellow-400 border-yellow-500/30" },
  connecting: { label: "Connecting", className: "bg-blue-500/15 text-blue-600 dark:text-blue-400 border-blue-500/30" },
  online: { label: "Online", className: "bg-green-500/15 text-green-600 dark:text-green-400 border-green-500/30" },
  offline: { label: "Offline", className: "bg-red-500/15 text-red-600 dark:text-red-400 border-red-500/30" },
  unknown: { label: "Unknown", className: "" },
};

function StatusBadge({ router, now }: { router: Doc<"routers">; now: number }) {
  const connection = getRouterConnection(router, now);
  const badge = CONNECTION_BADGES[connection];
  if (connection === "unknown") return <Badge variant="secondary">{badge.label}</Badge>;
  return <Badge className={badge.className}>{badge.label}</Badge>;
}

function relativeTime(iso: string | undefined, now: number): string {
  if (!iso) return "never";
  const seconds = Math.max(0, Math.round((now - new Date(iso).getTime()) / 1000));
  if (seconds < 60) return "just now";
  if (seconds < 3600) return `${Math.floor(seconds / 60)} min ago`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)} h ago`;
  return new Date(iso).toLocaleDateString();
}

function HealthLine({ router, now }: { router: Doc<"routers">; now: number }) {
  if (!router.serverId || !router.registeredAt) return null;
  return (
    <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-muted-foreground">
      <span className="inline-flex items-center gap-1.5">
        <span
          className={cn(
            "h-2 w-2 rounded-full",
            isTunnelFresh(router.handshakeAt, now) ? "bg-green-500" : router.handshakeAt ? "bg-red-500" : "bg-muted-foreground/40",
          )}
        />
        Tunnel: {relativeTime(router.handshakeAt, now)}
      </span>
      <span className="inline-flex items-center gap-1.5">
        <span className={cn("h-2 w-2 rounded-full", router.lastRadiusAt ? "bg-green-500" : "bg-muted-foreground/40")} />
        RADIUS: {relativeTime(router.lastRadiusAt, now)}
      </span>
    </div>
  );
}

function RouterCard({
  router,
  now,
  onViewConfig,
  onShowScript,
  onDelete,
}: {
  router: Doc<"routers">;
  now: number;
  onViewConfig: (r: Doc<"routers">) => void;
  onShowScript: (id: Id<"routers">) => void;
  onDelete: (id: Id<"routers">) => void;
}) {
  const stats = useQuery(api.routers.getStats, { routerId: router._id });

  const formatBytes = (bytes: number) => {
    if (bytes >= 1e9) return `${(bytes / 1e9).toFixed(1)} GB`;
    if (bytes >= 1e6) return `${(bytes / 1e6).toFixed(1)} MB`;
    if (bytes >= 1e3) return `${(bytes / 1e3).toFixed(1)} KB`;
    return `${bytes} B`;
  };

  return (
    <Card className="border-border/60 hover:border-primary/30 transition-colors">
      <CardHeader className="pb-3">
        <div className="flex items-start justify-between">
          <div className="flex items-center gap-3">
            <div className="h-9 w-9 rounded-lg bg-primary/10 border border-primary/20 flex items-center justify-center">
              <RouterIcon className="w-4 h-4 text-primary" />
            </div>
            <div>
              <CardTitle className="text-base">{router.name}</CardTitle>
              <CardDescription className="text-xs mt-0.5">{router.nasIdentifier}</CardDescription>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <StatusBadge router={router} now={now} />
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon" className="h-7 w-7 cursor-pointer">
                  <MoreVertical className="w-4 h-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                {router.serverId ? (
                  <DropdownMenuItem onClick={() => onShowScript(router._id)} className="cursor-pointer">
                    <TerminalSquare className="w-4 h-4 mr-2" /> Setup and checks
                  </DropdownMenuItem>
                ) : (
                  <DropdownMenuItem onClick={() => onViewConfig(router)} className="cursor-pointer">
                    <FileText className="w-4 h-4 mr-2" /> WireGuard Config
                  </DropdownMenuItem>
                )}
                <DropdownMenuItem
                  onClick={() => onDelete(router._id)}
                  className="text-destructive cursor-pointer"
                >
                  <Trash2 className="w-4 h-4 mr-2" /> Delete Router
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        {/* Details */}
        <div className="grid grid-cols-2 gap-2 text-xs text-muted-foreground">
          {router.model && (
            <div className="flex items-center gap-1.5">
              <Cpu className="w-3.5 h-3.5 shrink-0" />
              <span>{router.model}</span>
            </div>
          )}
          {router.location && (
            <div className="flex items-center gap-1.5">
              <MapPin className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{router.location}</span>
            </div>
          )}
          {router.ipAddress && (
            <div className="flex items-center gap-1.5">
              <Signal className="w-3.5 h-3.5 shrink-0" />
              <span>{router.ipAddress}</span>
            </div>
          )}
          <div className="flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
            <span className="font-mono">{router.tunnelIp}</span>
          </div>
        </div>

        <HealthLine router={router} now={now} />

        {/* Stats */}
        <div className="grid grid-cols-3 gap-2 pt-1">
          <StatTile
            label="Active Sessions"
            value={stats ? String(stats.activeSessions) : "—"}
            icon={<Activity className="w-3 h-3" />}
          />
          <StatTile
            label="↓ Download"
            value={stats ? formatBytes(stats.totalDownloadBytes) : "—"}
            icon={<Wifi className="w-3 h-3" />}
          />
          <StatTile
            label="↑ Upload"
            value={stats ? formatBytes(stats.totalUploadBytes) : "—"}
            icon={<WifiOff className="w-3 h-3" />}
          />
        </div>

        {router.lastSeen && (
          <p className="text-[10px] text-muted-foreground">
            Last seen: {new Date(router.lastSeen).toLocaleString()}
          </p>
        )}
      </CardContent>
    </Card>
  );
}

function StatTile({ label, value, icon }: { label: string; value: string; icon: React.ReactNode }) {
  return (
    <div className="rounded-md bg-muted/40 border border-border/40 p-2 text-center">
      <div className="flex items-center justify-center gap-1 text-muted-foreground mb-0.5">
        {icon}
        <span className="text-[9px] uppercase tracking-wide">{label}</span>
      </div>
      <p className="text-sm font-semibold text-foreground">{value}</p>
    </div>
  );
}

function RoutersPageInner({
  addOpen,
  onAddOpenChange,
  connectOpen,
  onConnectOpenChange,
}: {
  addOpen: boolean;
  onAddOpenChange: (v: boolean) => void;
  connectOpen: boolean;
  onConnectOpenChange: (v: boolean) => void;
}) {
  const routers = useQuery(api.routers.list, {});
  const removeRouter = useMutation(api.routers.remove);
  const now = useNow();
  const [configRouter, setConfigRouter] = useState<Doc<"routers"> | null>(null);
  const [scriptRouterId, setScriptRouterId] = useState<Id<"routers"> | null>(null);

  const handleDelete = async (id: Id<"routers">) => {
    if (!confirm("Delete this router? This will also remove its session history.")) return;
    try {
      await removeRouter({ id });
      toast.success("Router deleted");
    } catch {
      toast.error("Failed to delete router");
    }
  };

  if (routers === undefined) {
    return (
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {Array.from({ length: 3 }).map((_, i) => (
          <Skeleton key={i} className="h-52 w-full" />
        ))}
      </div>
    );
  }

  return (
    <>
      <NetworkHealthSummary routers={routers} now={now} />
      {routers.length === 0 ? (
        <Empty>
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <RouterIcon />
            </EmptyMedia>
            <EmptyTitle>No routers yet</EmptyTitle>
            <EmptyDescription>
              Connect your first MikroTik router. You get one script that sets up the tunnel, RADIUS, PPPoE and Hotspot.
            </EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Button size="sm" className="cursor-pointer" onClick={() => onConnectOpenChange(true)}>
              <Link2 className="w-4 h-4 mr-2" /> Connect router
            </Button>
          </EmptyContent>
        </Empty>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {routers.map((router) => (
            <RouterCard
              key={router._id}
              router={router}
              now={now}
              onViewConfig={setConfigRouter}
              onShowScript={setScriptRouterId}
              onDelete={handleDelete}
            />
          ))}
        </div>
      )}

      <AddRouterDialog open={addOpen} onOpenChange={onAddOpenChange} />
      <ConnectRouterDialog open={connectOpen} onOpenChange={onConnectOpenChange} onCreated={setScriptRouterId} />
      <RouterScriptDialog routerId={scriptRouterId} onClose={() => setScriptRouterId(null)} />

      {configRouter && (
        <WireGuardConfigDialog
          router={configRouter}
          open={!!configRouter}
          onOpenChange={(v) => { if (!v) setConfigRouter(null); }}
        />
      )}
    </>
  );
}

export default function RoutersPage() {
  const [addOpen, setAddOpen] = useState(false);
  const [connectOpen, setConnectOpen] = useState(false);

  return (
    <div className="space-y-6 p-4 md:p-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-foreground flex items-center gap-2">
            <RouterIcon className="w-6 h-6 text-primary" />
            Router Management
          </h1>
          <p className="text-sm text-muted-foreground mt-1">
            Manage MikroTik routers via WireGuard tunnel. Each router connects to FreeRADIUS for subscriber authentication.
          </p>
        </div>
        <Authenticated>
          <div className="flex gap-2">
            <Button variant="secondary" className="cursor-pointer" onClick={() => setAddOpen(true)}>
              <Plus className="w-4 h-4 mr-2" /> Add manually
            </Button>
            <Button className="cursor-pointer" onClick={() => setConnectOpen(true)}>
              <Link2 className="w-4 h-4 mr-2" /> Connect router
            </Button>
          </div>
        </Authenticated>
      </div>

      {/* Info banner */}
      <div className="rounded-lg border border-primary/20 bg-primary/5 p-4 text-sm space-y-1">
        <p className="font-semibold text-foreground">Architecture Overview</p>
        <div className="grid sm:grid-cols-3 gap-3 mt-2 text-xs text-muted-foreground">
          <div className="flex items-start gap-2">
            <div className="w-5 h-5 rounded bg-primary/20 flex items-center justify-center shrink-0 mt-0.5">
              <span className="text-primary font-bold text-[10px]">1</span>
            </div>
            <span><strong className="text-foreground">WireGuard</strong> — Each router creates an encrypted VPN tunnel to the billing server for management traffic.</span>
          </div>
          <div className="flex items-start gap-2">
            <div className="w-5 h-5 rounded bg-primary/20 flex items-center justify-center shrink-0 mt-0.5">
              <span className="text-primary font-bold text-[10px]">2</span>
            </div>
            <span><strong className="text-foreground">FreeRADIUS</strong> — MikroTik queries FreeRADIUS via rlm_rest. This billing system serves auth/accounting via HTTP.</span>
          </div>
          <div className="flex items-start gap-2">
            <div className="w-5 h-5 rounded bg-primary/20 flex items-center justify-center shrink-0 mt-0.5">
              <span className="text-primary font-bold text-[10px]">3</span>
            </div>
            <span><strong className="text-foreground">Subscribers</strong> — PPPoE/hotspot credentials in the billing system are automatically used for RADIUS auth decisions.</span>
          </div>
        </div>
      </div>

      <Unauthenticated>
        <div className="flex items-center justify-center py-12">
          <SignInButton />
        </div>
      </Unauthenticated>

      <Authenticated>
        <ServersSection />
        <RoutersPageInner
          addOpen={addOpen}
          onAddOpenChange={setAddOpen}
          connectOpen={connectOpen}
          onConnectOpenChange={setConnectOpen}
        />
      </Authenticated>
    </div>
  );
}
