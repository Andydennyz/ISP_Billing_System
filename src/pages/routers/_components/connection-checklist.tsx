import { CheckCircle2, CircleDashed, XCircle } from "lucide-react";
import { cn } from "@/lib/utils.ts";
import type { ChecklistItem, CheckState } from "../_lib/router-health.ts";

const ICONS: Record<CheckState, { icon: typeof CheckCircle2; className: string }> = {
  done: { icon: CheckCircle2, className: "text-green-600 dark:text-green-400" },
  pending: { icon: CircleDashed, className: "text-muted-foreground animate-spin [animation-duration:3s]" },
  failed: { icon: XCircle, className: "text-destructive" },
};

/** Live, auto-updating list of onboarding checks for one router. */
export default function ConnectionChecklist({ items }: { items: ChecklistItem[] }) {
  // Only the first unfinished step spins, so the admin sees where things are stuck
  const firstOpen = items.findIndex((item) => item.state !== "done");

  return (
    <ol className="space-y-2.5">
      {items.map((item, index) => {
        const { icon: Icon, className } = ICONS[item.state];
        const idle = item.state === "pending" && index !== firstOpen;
        return (
          <li key={item.id} className="flex items-start gap-3">
            <Icon className={cn("w-5 h-5 shrink-0 mt-0.5", className, idle && "animate-none opacity-50")} />
            <div className="min-w-0">
              <p className={cn("text-sm font-medium", idle ? "text-muted-foreground" : "text-foreground")}>
                {item.label}
              </p>
              <p className="text-xs text-muted-foreground">{item.hint}</p>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
