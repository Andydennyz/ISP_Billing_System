import { useState } from "react";
import { useQuery } from "convex/react";
import { api } from "@/convex/_generated/api.js";
import type { Id } from "@/convex/_generated/dataModel.d.ts";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog.tsx";
import { Button } from "@/components/ui/button.tsx";
import { Skeleton } from "@/components/ui/skeleton.tsx";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert.tsx";
import { Check, Copy, Download, TerminalSquare } from "lucide-react";
import { buildServerInstallScript } from "../_lib/server-install-script.ts";
import { downloadTextFile } from "./wireguard-keygen.ts";

type Props = {
  serverId: Id<"network_servers"> | null;
  onClose: () => void;
};

const STEPS = [
  "Log in to a fresh Ubuntu 22.04+ or Debian 12+ server as root.",
  "Paste the script below into the terminal and press Enter.",
  "Wait about two minutes. This page shows the server as Online once it reports in.",
];

export default function ServerInstallDialog({ serverId, onClose }: Props) {
  const info = useQuery(api.servers.getInstallInfo, serverId ? { id: serverId } : "skip");
  const [copied, setCopied] = useState(false);

  const script = info ? buildServerInstallScript(info) : "";

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(script);
      setCopied(true);
      toast.success("Install script copied");
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error("Copy failed. Select the script text and copy it manually.");
    }
  };

  return (
    <Dialog open={serverId !== null} onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="sm:max-w-3xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <TerminalSquare className="w-5 h-5 text-primary" />
            Server install script
          </DialogTitle>
          <DialogDescription>
            Installs WireGuard and FreeRADIUS and connects them to this billing dashboard.
          </DialogDescription>
        </DialogHeader>

        <ol className="space-y-1.5 text-sm text-muted-foreground list-decimal pl-5">
          {STEPS.map((step) => (
            <li key={step}>{step}</li>
          ))}
        </ol>

        <Alert>
          <AlertTitle>Keep this script private</AlertTitle>
          <AlertDescription>
            It contains this server's secret access token. Anyone with it can read subscriber login data.
          </AlertDescription>
        </Alert>

        {info === undefined ? (
          <Skeleton className="h-64 w-full" />
        ) : info === null ? (
          <p className="text-sm text-destructive">This server no longer exists.</p>
        ) : (
          <>
            <pre className="max-h-80 overflow-auto rounded-lg border border-border bg-muted/40 p-3 text-xs font-mono whitespace-pre">
              {script}
            </pre>
            <div className="flex flex-wrap gap-2">
              <Button onClick={handleCopy} className="cursor-pointer">
                {copied ? <Check className="w-4 h-4 mr-2" /> : <Copy className="w-4 h-4 mr-2" />}
                {copied ? "Copied" : "Copy script"}
              </Button>
              <Button
                variant="secondary"
                className="cursor-pointer"
                onClick={() => downloadTextFile("install-network-server.sh", script)}
              >
                <Download className="w-4 h-4 mr-2" /> Download .sh
              </Button>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
