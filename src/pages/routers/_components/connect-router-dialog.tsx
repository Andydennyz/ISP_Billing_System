import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { ConvexError } from "convex/values";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { toast } from "sonner";
import { api } from "@/convex/_generated/api.js";
import type { Id } from "@/convex/_generated/dataModel.d.ts";
import { INTERFACE_PATTERN, parseCustomerNetwork } from "@/convex/router_network.ts";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog.tsx";
import { Button } from "@/components/ui/button.tsx";
import { Input } from "@/components/ui/input.tsx";
import { Label } from "@/components/ui/label.tsx";
import { Switch } from "@/components/ui/switch.tsx";
import { Spinner } from "@/components/ui/spinner.tsx";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select.tsx";

const networkField = z
  .string()
  .refine((value) => parseCustomerNetwork(value) !== null, "Use a /16 or /24 network like 10.100.0.0/16");
const interfaceField = z.string().regex(INTERFACE_PATTERN, "Enter a RouterOS interface name, e.g. ether2");

const schema = z
  .object({
    name: z.string().trim().min(2, "Give the router a name").max(60),
    serverId: z.string().min(1, "Choose a network server"),
    location: z.string().optional(),
    pppoeEnabled: z.boolean(),
    pppoeInterface: z.string(),
    pppoeNetwork: z.string(),
    hotspotEnabled: z.boolean(),
    hotspotInterface: z.string(),
    hotspotNetwork: z.string(),
  })
  .superRefine((data, ctx) => {
    if (!data.pppoeEnabled && !data.hotspotEnabled) {
      ctx.addIssue({ code: "custom", path: ["pppoeEnabled"], message: "Enable PPPoE, Hotspot, or both" });
    }
    const check = (enabled: boolean, prefix: "pppoe" | "hotspot", iface: string, network: string) => {
      if (!enabled) return;
      const ifaceResult = interfaceField.safeParse(iface);
      if (!ifaceResult.success) {
        ctx.addIssue({ code: "custom", path: [`${prefix}Interface`], message: ifaceResult.error.issues[0].message });
      }
      const netResult = networkField.safeParse(network);
      if (!netResult.success) {
        ctx.addIssue({ code: "custom", path: [`${prefix}Network`], message: netResult.error.issues[0].message });
      }
    };
    check(data.pppoeEnabled, "pppoe", data.pppoeInterface, data.pppoeNetwork);
    check(data.hotspotEnabled, "hotspot", data.hotspotInterface, data.hotspotNetwork);
  });

type FormValues = z.infer<typeof schema>;

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated: (id: Id<"routers">) => void;
};

const DEFAULTS: FormValues = {
  name: "",
  serverId: "",
  location: "",
  pppoeEnabled: true,
  pppoeInterface: "ether2",
  pppoeNetwork: "10.100.0.0/16",
  hotspotEnabled: false,
  hotspotInterface: "ether3",
  hotspotNetwork: "10.110.0.0/24",
};

function FieldError({ message }: { message?: string }) {
  return message ? <p className="text-xs text-destructive">{message}</p> : null;
}

export default function ConnectRouterDialog({ open, onOpenChange, onCreated }: Props) {
  const servers = useQuery(api.servers.list, open ? {} : "skip");
  const createRouter = useMutation(api.router_onboarding.create);
  const [saving, setSaving] = useState(false);

  const form = useForm<FormValues>({ resolver: zodResolver(schema), defaultValues: DEFAULTS });
  const { register, handleSubmit, watch, setValue, reset, formState: { errors } } = form;
  const pppoeEnabled = watch("pppoeEnabled");
  const hotspotEnabled = watch("hotspotEnabled");
  const serverId = watch("serverId");

  const readyServers = useMemo(() => (servers ?? []).filter((s) => s.publicKey), [servers]);
  const selectedServerId = serverId || (readyServers.length === 1 ? readyServers[0]._id : "");

  useEffect(() => {
    if (open && !serverId && readyServers.length === 1) {
      setValue("serverId", readyServers[0]._id, { shouldValidate: true });
    }
  }, [open, readyServers, serverId, setValue]);

  const onSubmit = async (data: FormValues) => {
    const server = readyServers.find((s) => s._id === (data.serverId || selectedServerId));
    if (!server) {
      toast.error("Choose a network server");
      return;
    }
    setSaving(true);
    try {
      const id = await createRouter({
        name: data.name,
        serverId: server._id,
        location: data.location,
        pppoe: data.pppoeEnabled ? { interface: data.pppoeInterface, network: data.pppoeNetwork } : null,
        hotspot: data.hotspotEnabled ? { interface: data.hotspotInterface, network: data.hotspotNetwork } : null,
      });
      reset(DEFAULTS);
      onOpenChange(false);
      onCreated(id);
    } catch (error) {
      const message =
        error instanceof ConvexError && typeof error.data?.message === "string" ? error.data.message : null;
      toast.error(message ?? "Could not create the router");
    } finally {
      setSaving(false);
    }
  };

  const noServerReady = servers !== undefined && readyServers.length === 0;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Connect a MikroTik router</DialogTitle>
          <DialogDescription>
            You will get one script to paste into the router. It sets up the secure tunnel, RADIUS, PPPoE and Hotspot.
          </DialogDescription>
        </DialogHeader>

        {noServerReady ? (
          <p className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-700 dark:text-amber-300">
            Set up a network server first and run its install script. Routers connect through it.
          </p>
        ) : (
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-5">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="router-name">Router name</Label>
                <Input id="router-name" placeholder="Westlands tower" {...register("name")} />
                <FieldError message={errors.name?.message} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="router-location">Location</Label>
                <Input id="router-location" placeholder="Nairobi, Westlands" {...register("location")} />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label>Network server</Label>
              <Select
                value={selectedServerId}
                onValueChange={(value) => setValue("serverId", value, { shouldValidate: true })}
              >
                <SelectTrigger className="cursor-pointer">
                  <SelectValue placeholder={servers === undefined ? "Loading..." : "Choose a server"} />
                </SelectTrigger>
                <SelectContent>
                  {readyServers.map((s) => (
                    <SelectItem key={s._id} value={s._id} className="cursor-pointer">
                      {s.name} ({s.endpointHost})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <FieldError message={selectedServerId ? undefined : errors.serverId?.message} />
            </div>

            <ServiceBlock
              title="PPPoE"
              description="Customers dial in with a username and password."
              enabled={pppoeEnabled}
              onToggle={(v) => setValue("pppoeEnabled", v, { shouldValidate: true })}
              interfaceProps={register("pppoeInterface")}
              networkProps={register("pppoeNetwork")}
              interfaceError={errors.pppoeInterface?.message}
              networkError={errors.pppoeNetwork?.message}
              idPrefix="pppoe"
            />
            <ServiceBlock
              title="Hotspot"
              description="Customers log in through a captive portal page."
              enabled={hotspotEnabled}
              onToggle={(v) => setValue("hotspotEnabled", v, { shouldValidate: true })}
              interfaceProps={register("hotspotInterface")}
              networkProps={register("hotspotNetwork")}
              interfaceError={errors.hotspotInterface?.message}
              networkError={errors.hotspotNetwork?.message}
              idPrefix="hotspot"
            />
            <FieldError message={errors.pppoeEnabled?.message} />

            <DialogFooter>
              <Button type="button" variant="ghost" className="cursor-pointer" onClick={() => onOpenChange(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={saving || servers === undefined} className="cursor-pointer">
                {saving ? <Spinner /> : null}
                Create and get script
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}

type ServiceBlockProps = {
  title: string;
  description: string;
  enabled: boolean;
  onToggle: (value: boolean) => void;
  interfaceProps: ReturnType<ReturnType<typeof useForm<FormValues>>["register"]>;
  networkProps: ReturnType<ReturnType<typeof useForm<FormValues>>["register"]>;
  interfaceError?: string;
  networkError?: string;
  idPrefix: string;
};

function ServiceBlock(props: ServiceBlockProps) {
  return (
    <div className="rounded-lg border border-border/60 p-3 space-y-3">
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="text-sm font-medium text-foreground">{props.title}</p>
          <p className="text-xs text-muted-foreground">{props.description}</p>
        </div>
        <Switch checked={props.enabled} onCheckedChange={props.onToggle} className="cursor-pointer" />
      </div>
      {props.enabled && (
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor={`${props.idPrefix}-iface`} className="text-xs">Customer-facing port</Label>
            <Input id={`${props.idPrefix}-iface`} placeholder="ether2" {...props.interfaceProps} />
            <FieldError message={props.interfaceError} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor={`${props.idPrefix}-net`} className="text-xs">Customer address range</Label>
            <Input id={`${props.idPrefix}-net`} placeholder="10.100.0.0/16" {...props.networkProps} />
            <FieldError message={props.networkError} />
          </div>
        </div>
      )}
    </div>
  );
}
