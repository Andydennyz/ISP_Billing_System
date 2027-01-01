import { NavLink, useLocation, useNavigate } from "react-router-dom";
import { cn } from "@/lib/utils.ts";
import {
  LayoutDashboard,
  Rocket,
  Users,
  Network,
  Package,
  TrendingUp,
  ArrowLeftRight,
  CreditCard,
  TicketCheck,
  MessageSquare,
  Sparkles,
  Lightbulb,
  Settings,
  Zap,
  ChevronRight,
  X,
  BarChart2,
  Router as RouterIcon,
  Activity,
  ShieldCheck,
  ChevronDown,
  CreditCard as CreditCardIcon,
  Lightbulb as LightbulbIcon,
  LogOut,
  UserRound,
} from "lucide-react";
import { useAuth } from "@/hooks/use-auth.ts";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar.tsx";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu.tsx";
import { toast } from "sonner";
import { preloadPage } from "@/lib/lazy-pages.tsx";

type NavItem = {
  icon: React.ComponentType<{ className?: string; size?: number }>;
  label: string;
  href: string;
  badge?: string;
};

const navItems: NavItem[] = [
  { icon: LayoutDashboard, label: "Dashboard", href: "/dashboard" },
  { icon: Rocket, label: "Onboarding", href: "/onboarding" },
  { icon: Users, label: "Subscribers", href: "/subscribers" },
  { icon: Network, label: "Network", href: "/network" },
  { icon: RouterIcon, label: "Routers", href: "/routers" },
  { icon: Activity, label: "Sessions", href: "/sessions" },
  { icon: ShieldCheck, label: "RADIUS Logs", href: "/radius-logs" },
  { icon: Package, label: "Packages", href: "/packages" },
  { icon: TrendingUp, label: "Financials", href: "/financials" },
  { icon: ArrowLeftRight, label: "Transactions", href: "/transactions" },
  { icon: CreditCard, label: "My Billing", href: "/billing" },
  { icon: TicketCheck, label: "Tickets", href: "/tickets", badge: "New" },
  { icon: MessageSquare, label: "SMS Reports", href: "/sms-reports" },
  { icon: Sparkles, label: "What's New", href: "/whats-new" },
  { icon: Lightbulb, label: "Feature Requests", href: "/feature-requests" },
  { icon: Settings, label: "Settings", href: "/settings" },
];

type SidebarProps = {
  open: boolean;
  onClose: () => void;
};

export default function Sidebar({ open, onClose }: SidebarProps) {
  const location = useLocation();
  const navigate = useNavigate();
  const { user, removeUser } = useAuth();
  const displayName = user?.profile?.name ?? user?.profile?.email ?? "Operator";
  const profileImage = user?.profile?.picture;
  const avatarUrl = typeof profileImage === "string" ? profileImage : undefined;
  const initial = displayName.trim().charAt(0).toUpperCase() || "U";

  const navigateFromAccountMenu = (path: string) => {
    navigate(path);
    onClose();
  };

  const preloadOnIntent = (path: string) => {
    void preloadPage(path).catch((error: unknown) => {
      console.error(`Could not preload ${path}`, error);
    });
  };

  const handleSignOut = async () => {
    try {
      await removeUser();
      onClose();
    } catch (error) {
      toast.error("Could not sign out", {
        description: error instanceof Error ? error.message : undefined,
      });
    }
  };

  return (
    <>
      {/* Mobile overlay */}
      {open && (
        <div
          className="app-sidebar-overlay fixed inset-0 z-40 bg-black/60 lg:hidden"
          onClick={onClose}
        />
      )}

      {/* Sidebar */}
      <aside
        className={cn(
          "app-sidebar fixed inset-y-0 left-0 z-50 flex w-[260px] flex-col bg-sidebar/90 backdrop-blur-md border-r border-sidebar-border shadow-[16px_0_48px_rgba(0,0,0,0.18)]",
          "transition-transform duration-200 ease-out",
          open ? "translate-x-0" : "-translate-x-full",
          "lg:translate-x-0 lg:static lg:z-auto",
        )}
      >
        {/* Logo */}
        <div className="flex h-16 items-center justify-between px-5 border-b border-sidebar-border">
          <div className="flex items-center gap-2.5">
            <div className="relative flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-primary/25 to-accent/20 border border-primary/30 shadow-[0_0_22px_rgba(73,208,245,0.14)]">
              <Zap size={16} className="text-primary" />
              <div className="absolute inset-0 rounded-lg bg-primary/5 blur-sm" />
            </div>
            <div>
              <p className="text-sm font-bold tracking-wide text-foreground">ISP Billing</p>
              <p className="text-[10px] font-medium tracking-[0.18em] text-primary uppercase">
                Network console
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="lg:hidden rounded-md p-1 text-muted-foreground hover:text-foreground hover:bg-white/5 transition-colors"
          >
            <X size={16} />
          </button>
        </div>

        {/* Navigation */}
        <nav className="flex-1 overflow-y-auto py-4 px-3 space-y-0.5">
          {navItems.map((item) => {
            const isActive =
              item.href === "/dashboard"
                ? location.pathname === "/dashboard" || location.pathname === "/"
                : location.pathname.startsWith(item.href);

            return (
              <NavLink
                key={item.href}
                to={item.href}
                onClick={onClose}
                onPointerEnter={() => preloadOnIntent(item.href)}
                onFocus={() => preloadOnIntent(item.href)}
                className={cn(
                  "group relative flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium",
                  "transition-colors duration-150 cursor-pointer",
                  isActive
                    ? [
                        "bg-gradient-to-r from-primary/15 via-primary/[0.07] to-transparent",
                        "text-primary border-l-2 border-primary",
                        "shadow-[inset_0_0_20px_rgba(73,208,245,0.04),0_0_20px_rgba(73,208,245,0.07)]",
                      ]
                    : [
                        "text-muted-foreground border-l-2 border-transparent",
                        "hover:text-sidebar-foreground hover:bg-white/5",
                      ],
                )}
              >
                <item.icon
                  size={17}
                  className={cn(
                    "shrink-0 transition-colors",
                    isActive ? "text-primary" : "text-muted-foreground group-hover:text-sidebar-foreground",
                  )}
                />
                <span className="flex-1">{item.label}</span>
                {item.badge && (
                  <span className="rounded-full bg-primary/20 border border-primary/30 px-1.5 py-0.5 text-[10px] font-semibold text-primary">
                    {item.badge}
                  </span>
                )}
                {isActive && (
                  <ChevronRight size={14} className="text-primary/60 shrink-0" />
                )}
              </NavLink>
            );
          })}
        </nav>

        {/* User profile */}
        <div className="border-t border-sidebar-border p-3">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                aria-label={`Open account menu for ${displayName}`}
                className="group flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left transition-colors hover:bg-white/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                <div className="relative shrink-0">
                  <Avatar className="size-8 border border-primary/30 bg-gradient-to-br from-primary/40 to-accent/40">
                    {avatarUrl && (
                      <AvatarImage src={avatarUrl} alt={`${displayName}'s profile picture`} />
                    )}
                    <AvatarFallback className="bg-transparent text-xs font-bold text-foreground">
                      {initial}
                    </AvatarFallback>
                  </Avatar>
                  <span className="absolute -bottom-0.5 -right-0.5 size-2.5 rounded-full border-2 border-sidebar bg-green-400" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-foreground">{displayName}</p>
                  <p className="text-[10px] font-medium tracking-wider text-primary uppercase">
                    Operator Portal
                  </p>
                </div>
                <ChevronDown
                  size={14}
                  aria-hidden="true"
                  className="shrink-0 text-muted-foreground transition-transform group-data-[state=open]:rotate-180 group-hover:text-foreground"
                />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent
              side="top"
              align="start"
              sideOffset={8}
              className="w-[232px] border-sidebar-border bg-card"
            >
              <DropdownMenuLabel className="font-normal">
                <p className="truncate text-sm font-medium text-foreground">{displayName}</p>
                {user?.profile?.email && (
                  <p className="truncate text-xs text-muted-foreground">{user.profile.email}</p>
                )}
              </DropdownMenuLabel>
              <DropdownMenuSeparator />
              <DropdownMenuItem onSelect={() => navigateFromAccountMenu("/settings")}>
                <UserRound />
                Profile & Settings
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => navigateFromAccountMenu("/billing")}>
                <CreditCardIcon />
                My Billing
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => navigateFromAccountMenu("/feature-requests")}>
                <LightbulbIcon />
                Feature Requests
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                variant="destructive"
                onSelect={() => void handleSignOut()}
              >
                <LogOut />
                Sign out
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </aside>
    </>
  );
}
