import { Activity, ArrowUpRight, Network, Server } from "lucide-react";
import { Link } from "react-router-dom";

type NetworkPulseProps = {
  onlineDevices: number;
  totalDevices: number;
  onlineSubscribers: number;
};

export default function NetworkPulse({
  onlineDevices,
  totalDevices,
  onlineSubscribers,
}: NetworkPulseProps) {
  const hasOnlineDevices = onlineDevices > 0;
  const status = totalDevices === 0 ? "No devices yet" : hasOnlineDevices ? "Network live" : "All devices offline";

  return (
    <div className="rounded-xl border border-white/[0.07] bg-black/15 px-3 pb-3 pt-2">
      <div className="mb-1 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className="relative flex size-2">
            {hasOnlineDevices && (
              <span className="absolute inline-flex size-full animate-ping rounded-full bg-emerald-400 opacity-40" />
            )}
            <span
              className={`relative inline-flex size-2 rounded-full ${
                hasOnlineDevices ? "bg-emerald-400" : "bg-amber-400"
              }`}
            />
          </span>
          <span className="text-xs font-medium text-foreground">{status}</span>
        </div>
        <span className="text-[10px] text-muted-foreground">LIVE PULSE</span>
      </div>

      <div className="relative h-[118px] overflow-hidden">
        <div className="absolute inset-x-8 bottom-2 h-8 rounded-full bg-primary/10 blur-2xl" />
        <svg
          aria-label={`${onlineDevices} of ${totalDevices} network devices online`}
          className="relative h-full w-full"
          role="img"
          viewBox="0 0 320 140"
          preserveAspectRatio="xMidYMid meet"
        >
          <defs>
            <radialGradient id="network-core">
              <stop offset="0%" stopColor="oklch(0.78 0.13 205)" stopOpacity="0.4" />
              <stop offset="100%" stopColor="oklch(0.78 0.13 205)" stopOpacity="0.02" />
            </radialGradient>
          </defs>
          <g fill="none" stroke="oklch(0.78 0.13 205 / 0.32)" strokeWidth="1.4">
            <path className="network-flow" d="M160 70 52 35" />
            <path className="network-flow" d="M160 70 46 105" />
            <path className="network-flow" d="M160 70 268 35" />
            <path className="network-flow" d="M160 70 274 105" />
            <path className="network-flow" d="M160 70 160 16" />
            <path className="network-flow" d="M160 70 160 124" />
          </g>
          <circle cx="160" cy="70" r="38" fill="url(#network-core)" />
          <circle cx="160" cy="70" r="23" fill="oklch(0.2 0.025 230)" stroke="oklch(0.78 0.13 205 / 0.55)" />
          <foreignObject x="148" y="58" width="24" height="24">
            <Network className="size-6 text-primary" />
          </foreignObject>
          {[
            [52, 35],
            [46, 105],
            [268, 35],
            [274, 105],
            [160, 16],
            [160, 124],
          ].map(([x, y], index) => (
            <g key={`${x}-${y}`}>
              <circle
                cx={x}
                cy={y}
                r={index % 3 === 0 ? 8 : 6}
                fill="oklch(0.2 0.02 230)"
                stroke={hasOnlineDevices ? "oklch(0.76 0.15 155 / 0.72)" : "oklch(0.82 0.14 75 / 0.7)"}
                strokeWidth="1.5"
              />
              <circle
                cx={x}
                cy={y}
                r="2"
                fill={hasOnlineDevices ? "oklch(0.76 0.15 155)" : "oklch(0.82 0.14 75)"}
              />
            </g>
          ))}
        </svg>
        <div className="pointer-events-none absolute inset-x-0 bottom-2 flex justify-center">
          <div className="rounded-full border border-white/[0.08] bg-background/90 px-2.5 py-1 text-[10px] text-muted-foreground shadow-lg backdrop-blur-md">
            <span className="font-semibold text-foreground">{onlineDevices}</span> / {totalDevices} devices
            <span className="mx-1.5 text-white/20">·</span>
            <span className="font-semibold text-primary">{onlineSubscribers.toLocaleString()}</span> subscribers online
          </div>
        </div>
      </div>

      <Link
        to="/network"
        className="group mt-1 flex items-center justify-between rounded-lg px-2 py-1.5 text-xs text-muted-foreground transition-colors hover:bg-white/[0.04] hover:text-primary"
      >
        <span className="flex items-center gap-1.5">
          {hasOnlineDevices ? <Activity size={13} /> : <Server size={13} />}
          Open network overview
        </span>
        <ArrowUpRight size={13} className="transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
        <span className="sr-only">Network overview</span>
      </Link>
    </div>
  );
}
