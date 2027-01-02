import { useState } from "react";
import { useMutation, useQuery } from "convex/react";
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
import { Spinner } from "@/components/ui/spinner.tsx";
import { Check, CheckCircle2, Copy, Download, KeyRound, TerminalSquare } from "lucide-react";
import { buildRouterOnboardingScript } from "../_lib/router-onboarding-script.ts";
import { downloadTextFile } from "./wireguard-keygen.ts";
import ConnectionChecklist from "./connection-checklist.tsx";
import useNow from "../_hooks/use-now.ts";
import { buildConnectionChecklist } from "../_lib/router-health.ts";
import { getServerStatus } from "../_lib/server-status.ts";

type Props = {
  routerId: Id<"routers"> | null;
  onClose: () => void;
};

const STEPS = [
  "Open Winbox, connect to the router, and click New Terminal.",
  "Paste the whole script and press Enter.",
  "Wait for \"Registered with billing\". This window updates on its own.",
];

export default function RouterScriptDialog({ routerId, onClose }: Props) {
  const info = useQuery(api.router_onboarding.getScriptInfo, routerId ? { id: routerId } : "skip");
  const issueNewToken = useMutation(api.router_onboarding.issueNewToken);
  const now = useNow(5000);
  const [copied, setCopied] = useState(false);
  const [issuing, setIssuing] = useState(false);
  const [freshToken, setFreshToken] = useState<{ routerId: Id<"routers">; token: string } | null>(null);

  const activeToken =
    routerId && freshToken?.routerId === routerId ? freshToken.token : info?.onboardingToken;
  const script = info && activeToken
    ? buildRouterOnboardingScript({ ...info, onboardingToken: activeToken })
    : "";

  const checklist = info
    ? buildConnectionChecklist(
        {
          registeredAt: info.registeredAt,
          serverOnline: getServerStatus(info.server, now) === "online",
          peerInstalled: info.peerInstalled,
          handshakeAt: info.handshakeAt,
          lastRadiusAt: info.lastRadiusAt,
        },
        now,
      )
    : [];

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(script);
      setCopied(true);
      toast.success("Router script copied");
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error("Copy failed. Select the script text and copy it manually.");
    }
  };

  const handleNewToken = async () => {
    if (!routerId) return;
    setIssuing(true);
    try {
      const token = await issueNewToken({ id: routerId });
      setFreshToken({ routerId, token });
      setCopied(false);
      toast.success("Fresh script generated. Copy the updated script before running it.");
    } catch {
      toast.error("Could not create a new script");
    } finally {
      setIssuing(false);
    }
  };

  return (
    <Dialog open={routerId !== null} onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="sm:max-w-3xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <TerminalSquare className="w-5 h-5 text-primary" />
            Router setup script{info ? ` for ${info.name}` : ""}
          </DialogTitle>
          <DialogDescription>
            One paste configures WireGuard, RADIUS, PPPoE and Hotspot, then registers the router. Requires RouterOS v7.
          </DialogDescription>
        </DialogHeader>

        {info === undefined ? (
          <Skeleton className="h-64 w-full" />
        ) : info === null ? (
          <p className="text-sm text-destructive">This router was not set up through automatic onboarding.</p>
        ) : info.onboardingToken ? (
          <>
            {info.registeredAt && (
              <Alert>
                <KeyRound className="h-4 w-4" />
                <AlertTitle>Re-run script</AlertTitle>
                <AlertDescription>
                  Running it again replaces the router's tunnel key. The old key stops working.
                </AlertDescription>
              </Alert>
            )}
            <ol className="space-y-1.5 text-sm text-muted-foreground list-decimal pl-5">
              {STEPS.map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ol>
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
                onClick={() => downloadTextFile(`${info.nasIdentifier}-onboard.rsc`, script)}
              >
                <Download className="w-4 h-4 mr-2" /> Download .rsc
              </Button>
              <Button
                variant="secondary"
                className="cursor-pointer"
                onClick={handleNewToken}
                disabled={issuing}
              >
                {issuing ? <Spinner /> : <TerminalSquare className="w-4 h-4 mr-2" />}
                Generate a fresh script
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">
              This replaces the current one-time setup token. Use the newly generated script and do not share it.
            </p>
          </>
        ) : (
          <div className="space-y-4">
            <div className="flex items-start gap-3 rounded-lg border border-green-500/30 bg-green-500/10 p-4">
              <CheckCircle2 className="w-5 h-5 text-green-600 dark:text-green-400 shrink-0 mt-0.5" />
              <div className="space-y-1 text-sm">
                <p className="font-medium text-foreground">Router registered</p>
                <p className="text-muted-foreground">
                  Registered {info.registeredAt ? new Date(info.registeredAt).toLocaleString() : ""}. The checks below
                  update on their own.
                </p>
                {info.publicKey && (
                  <p className="font-mono text-xs text-muted-foreground break-all">Key: {info.publicKey}</p>
                )}
              </div>
            </div>
            <div className="rounded-lg border border-border p-4">
              <p className="text-sm font-semibold text-foreground pb-3">Connection checks</p>
              <ConnectionChecklist items={checklist} />
            </div>
            <Button variant="secondary" className="cursor-pointer" onClick={handleNewToken} disabled={issuing}>
              {issuing ? <Spinner /> : <TerminalSquare className="w-4 h-4 mr-2" />}
              Get a new script (after a router reset)
            </Button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
