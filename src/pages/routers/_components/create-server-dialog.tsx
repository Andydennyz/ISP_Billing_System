import { useState } from "react";
import { useMutation } from "convex/react";
import { ConvexError } from "convex/values";
import { api } from "@/convex/_generated/api.js";
import type { Id } from "@/convex/_generated/dataModel.d.ts";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { toast } from "sonner";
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
import { Spinner } from "@/components/ui/spinner.tsx";

const HOST_REGEX = /^[A-Za-z0-9]([A-Za-z0-9.-]*[A-Za-z0-9])?$/;
const SUBNET_REGEX = /^\d{1,3}\.\d{1,3}\.\d{1,3}\.0\/24$/;

const schema = z.object({
  name: z.string().min(2, "Give the server a name"),
  endpointHost: z.string().regex(HOST_REGEX, "Enter the server's public IP address or domain"),
  wireguardPort: z.coerce.number().int().min(1).max(65535),
  tunnelSubnet: z.string().regex(SUBNET_REGEX, "Use a /24 network like 10.200.0.0/24"),
});

type FormInput = z.input<typeof schema>;
type FormOutput = z.output<typeof schema>;

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated: (id: Id<"network_servers">) => void;
};

export default function CreateServerDialog({ open, onOpenChange, onCreated }: Props) {
  const createServer = useMutation(api.servers.create);
  const [saving, setSaving] = useState(false);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<FormInput, unknown, FormOutput>({
    resolver: zodResolver(schema),
    defaultValues: { name: "", endpointHost: "", wireguardPort: 51820, tunnelSubnet: "10.200.0.0/24" },
  });

  const onSubmit = async (data: FormOutput) => {
    setSaving(true);
    try {
      const id = await createServer(data);
      reset();
      onOpenChange(false);
      onCreated(id);
    } catch (error) {
      const message = error instanceof ConvexError ? (error.data as { message: string }).message : null;
      toast.error(message ?? "Could not create the server");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Create network server</DialogTitle>
          <DialogDescription>
            This is the Linux server (VPS) that will run WireGuard and FreeRADIUS for your routers.
            You will get one script to paste on it.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="server-name">Server name</Label>
            <Input id="server-name" placeholder="Main VPN and RADIUS" {...register("name")} />
            {errors.name && <p className="text-xs text-destructive">{errors.name.message}</p>}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="server-host">Public IP address or domain</Label>
            <Input id="server-host" placeholder="203.0.113.10 or vpn.example.com" {...register("endpointHost")} />
            {errors.endpointHost && <p className="text-xs text-destructive">{errors.endpointHost.message}</p>}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="server-port">WireGuard port</Label>
              <Input id="server-port" type="number" {...register("wireguardPort")} />
              {errors.wireguardPort && <p className="text-xs text-destructive">Port must be 1-65535</p>}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="server-subnet">Tunnel network</Label>
              <Input id="server-subnet" placeholder="10.200.0.0/24" {...register("tunnelSubnet")} />
              {errors.tunnelSubnet && <p className="text-xs text-destructive">{errors.tunnelSubnet.message}</p>}
            </div>
          </div>

          <DialogFooter>
            <Button type="button" variant="ghost" className="cursor-pointer" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving} className="cursor-pointer">
              {saving ? <Spinner /> : null}
              Create and get script
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
