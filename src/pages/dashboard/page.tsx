import { useQuery } from "convex/react";
import { api } from "@/convex/_generated/api.js";
import { Authenticated, Unauthenticated, AuthLoading } from "convex/react";
import { SignInButton } from "@/components/ui/signin.tsx";
import StatsCard from "./_components/stats-card.tsx";
import RevenueChart from "./_components/revenue-chart.tsx";
import SubscriberDonut from "./_components/subscriber-donut.tsx";
import RecentTransactions from "./_components/recent-transactions.tsx";
import NetworkPulse from "./_components/network-pulse.tsx";
import { useAuth } from "@/hooks/use-auth.ts";
import { Skeleton } from "@/components/ui/skeleton.tsx";
import { Link } from "react-router-dom";
import {
  Users,
  DollarSign,
  AlertCircle,
  Wifi,
  WifiOff,
  TicketCheck,
  RefreshCw,
  Activity,
  Database,
  Server,
  ArrowUpRight,
} from "lucide-react";
import { motion } from "motion/react";

function DashboardInner() {
  const { user } = useAuth();
  const stats = useQuery(api.dashboard.getStats, {});
  const revenueData = useQuery(api.dashboard.getRevenueChart, {});
  const recentTx = useQuery(api.dashboard.getRecentTransactions, {});
  const subscriberBreakdown = useQuery(api.dashboard.getSubscriberBreakdown, {});

  const isLoading = stats === undefined || revenueData === undefined;
  const networkAvailability =
    stats && stats.totalNetworkDevices > 0
      ? Math.min(100, Math.round((stats.onlineDevices / stats.totalNetworkDevices) * 100))
      : 0;

  const greeting = (() => {
    const hour = new Date().getHours();
    if (hour < 12) return "Good morning";
    if (hour < 17) return "Good afternoon";
    return "Good evening";
  })();

  const cards = [
    {
      title: "Active Subscribers",
      value: stats?.activeSubscribers ?? 0,
      icon: Users,
      iconBg: "bg-cyan-400/10 border-cyan-400/20",
      iconColor: "text-cyan-400",
      trend: { value: 11.0, isPositive: true },
      subStats: stats
        ? `${stats.pppoeCount} PPPoE · ${stats.hotspotCount} Hotspot`
        : undefined,
    },
    {
      title: "Monthly Revenue",
      value: stats?.monthlyRevenue ?? 0,
      icon: DollarSign,
      iconBg: "bg-green-400/10 border-green-400/20",
      iconColor: "text-green-400",
      trend: { value: 100.0, isPositive: true },
      subStats: stats ? `Today Ksh ${stats.todayRevenue.toLocaleString()}` : undefined,
      prefix: "Ksh",
    },
    {
      title: "Outstanding Invoices",
      value: stats?.pendingInvoices ?? 0,
      icon: AlertCircle,
      iconBg: "bg-amber-400/10 border-amber-400/20",
      iconColor: "text-amber-400",
      subStats: stats
        ? stats.outstandingAmount > 0
          ? `Ksh ${stats.outstandingAmount.toLocaleString()} outstanding`
          : "No unpaid invoices"
        : undefined,
    },
    {
      title: "Online Subscribers",
      value: stats?.onlineSubscribers ?? 0,
      icon: Wifi,
      iconBg: "bg-primary/10 border-primary/20",
      iconColor: "text-primary",
      trend: { value: 12.0, isPositive: true },
      subStats: stats
        ? `${Math.round(stats.totalSubscribers > 0 ? (stats.onlineSubscribers / stats.totalSubscribers) * 100 : 0)}% of total`
        : undefined,
    },
    {
      title: "Offline Subscribers",
      value: stats?.offlineSubscribers ?? 0,
      icon: WifiOff,
      iconBg: "bg-red-400/10 border-red-400/20",
      iconColor: "text-red-400",
      subStats: stats
        ? `${stats.expiredSubscribers} expired devices`
        : undefined,
    },
    {
      title: "Open Tickets",
      value: stats?.openTickets ?? 0,
      icon: TicketCheck,
      iconBg: "bg-accent/10 border-accent/20",
      iconColor: "text-accent",
      subStats: stats
        ? `${stats.totalNetworkDevices} total devices`
        : undefined,
    },
  ];

  return (
    <div className="mx-auto max-w-[1800px] space-y-6 p-4 sm:p-5 lg:p-7">
      {/* Operations overview */}
      <motion.div
        initial={{ opacity: 0, y: -10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.2 }}
        className="dashboard-hero"
      >
        <div className="dashboard-hero-main">
          <div className="dashboard-hero-heading">
            <div>
              <p className="dashboard-overline"><span className="dashboard-live-dot" /> NETWORK OPERATIONS CENTER</p>
              <h2>{greeting}, {user?.profile?.name ?? "Operator"}</h2>
              <p className="dashboard-hero-description">
                Your network at a glance. Here’s what’s happening today.
              </p>
            </div>
            <div className="dashboard-hero-actions">
              <select aria-label="Select dashboard period" className="dashboard-period-select">
                <option>This Month</option>
                <option>Last Month</option>
                <option>Last 3 Months</option>
                <option>This Year</option>
              </select>
              <button
                aria-label="Refresh dashboard"
                className="dashboard-refresh-button"
                onClick={() => window.location.reload()}
              >
                <RefreshCw size={16} />
              </button>
            </div>
          </div>
          <div className="dashboard-hero-footer">
            <div className="dashboard-hero-note">
              <span className="dashboard-hero-mark"><Activity size={15} /></span>
              <span>One connected view of your subscribers, billing, and infrastructure.</span>
            </div>
            <Link to="/network" className="dashboard-network-link">
              Open network <ArrowUpRight size={15} />
            </Link>
          </div>
        </div>
        <div className="dashboard-health-card">
          <div className="dashboard-health-heading">
            <span>DEVICE AVAILABILITY</span>
            <span className="dashboard-health-pulse"><i /> LIVE</span>
          </div>
          <div className="dashboard-health-ring-wrap">
            <svg viewBox="0 0 100 100" className="dashboard-health-ring" role="img" aria-label={`${networkAvailability}% of network devices online`}>
              <defs>
                <linearGradient id="health-ring-gradient" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="oklch(0.78 0.13 205)" />
                  <stop offset="100%" stopColor="oklch(0.72 0.16 290)" />
                </linearGradient>
              </defs>
              <circle className="dashboard-health-track" cx="50" cy="50" r="40" />
              <circle
                className="dashboard-health-progress"
                cx="50"
                cy="50"
                r="40"
                strokeDasharray="251.2"
                strokeDashoffset={251.2 * (1 - networkAvailability / 100)}
              />
            </svg>
            <div className="dashboard-health-value">
              <strong>{stats ? `${networkAvailability}%` : "—"}</strong>
              <span>available</span>
            </div>
          </div>
          <div className="dashboard-health-foot">
            <span><i /> {stats?.onlineDevices ?? 0} online</span>
            <span>{stats?.totalNetworkDevices ?? 0} devices</span>
          </div>
        </div>
      </motion.div>

      {/* Stats Grid */}
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.2, delay: 0.04 }}
        className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6"
      >
        {cards.map((card, i) => (
          <motion.div
            key={card.title}
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.2, delay: i * 0.025 }}
          >
            <StatsCard {...card} loading={isLoading} />
          </motion.div>
        ))}
      </motion.div>

      {/* Charts Row */}
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.2, delay: 0.08 }}
        className="grid grid-cols-1 gap-4 lg:grid-cols-3"
      >
        {/* Revenue Chart */}
        <div className="glass-panel lg:col-span-2 rounded-2xl p-5 sm:p-6">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-sm font-semibold text-foreground">Revenue</h3>
              <p className="text-xs text-muted-foreground mt-0.5">Last 30 days collection</p>
            </div>
            <div className="flex items-center gap-3 text-xs text-muted-foreground">
              <span className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm bg-primary/80" />
                Revenue
              </span>
              <span className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm bg-green-400/60" style={{ borderTop: "2px dashed oklch(0.72 0.18 145)" }} />
                Payments
              </span>
            </div>
          </div>
          <div className="h-56">
            {isLoading ? (
              <Skeleton className="h-full w-full" />
            ) : (
              <RevenueChart data={revenueData ?? []} loading={false} />
            )}
          </div>
        </div>

        {/* Subscriber Donut */}
        <div className="glass-panel rounded-2xl p-5 sm:p-6">
          <div className="mb-2">
            <h3 className="text-sm font-semibold text-foreground">Subscriber Status</h3>
            <p className="text-xs text-muted-foreground mt-0.5">Current distribution</p>
          </div>
          <div className="h-64">
            {isLoading ? (
              <Skeleton className="h-full w-full" />
            ) : (
              <SubscriberDonut
                data={
                  subscriberBreakdown ?? {
                    active: 0,
                    suspended: 0,
                    expired: 0,
                    pending: 0,
                    total: 0,
                  }
                }
                loading={false}
              />
            )}
          </div>

          {/* Action buttons */}
          <div className="flex gap-2 pt-2 border-t border-border mt-2">
            <button className="flex-1 rounded-lg border border-amber-400/30 bg-amber-400/10 py-1.5 text-xs font-medium text-amber-400 hover:bg-amber-400/20 transition-colors">
              View Suspended
            </button>
            <button className="flex-1 rounded-lg border border-primary/30 bg-primary/10 py-1.5 text-xs font-medium text-primary hover:bg-primary/20 transition-colors">
              Send Reminder
            </button>
          </div>
        </div>
      </motion.div>

      {/* Bottom Row */}
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.2, delay: 0.12 }}
        className="grid grid-cols-1 gap-4 lg:grid-cols-3"
      >
        {/* Recent Transactions */}
        <div className="glass-panel lg:col-span-2 rounded-2xl p-5 sm:p-6">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-sm font-semibold text-foreground">Recent Transactions</h3>
              <p className="text-xs text-muted-foreground mt-0.5">Latest payment activity</p>
            </div>
            <Link
              to="/transactions"
              className="text-xs font-medium text-primary transition-colors hover:text-primary/80"
            >
              View all →
            </Link>
          </div>
          <RecentTransactions data={recentTx ?? []} loading={recentTx === undefined} />
        </div>

        {/* Quick Stats */}
        <div className="glass-panel space-y-4 rounded-2xl p-5 sm:p-6">
          <div>
            <h3 className="text-sm font-semibold text-foreground">Network pulse</h3>
            <p className="mt-0.5 text-xs text-muted-foreground">Live connectivity snapshot</p>
          </div>

          {isLoading ? (
            <div className="space-y-3">
              {Array.from({ length: 4 }).map((_, i) => (
                <Skeleton key={i} className="h-12 w-full" />
              ))}
            </div>
          ) : (
            <div className="space-y-3">
              <NetworkPulse
                totalDevices={stats?.totalNetworkDevices ?? 0}
                onlineDevices={stats?.onlineDevices ?? 0}
                onlineSubscribers={stats?.onlineSubscribers ?? 0}
              />
              {[
                {
                  label: "Network Devices",
                  value: stats?.totalNetworkDevices ?? 0,
                  sub: `${stats?.onlineDevices ?? 0} online`,
                  icon: Server,
                  color: "text-cyan-400",
                },
                {
                  label: "Total Subscribers",
                  value: stats?.totalSubscribers ?? 0,
                  sub: `${stats?.activeSubscribers ?? 0} active`,
                  icon: Users,
                  color: "text-green-400",
                },
                {
                  label: "Pending Invoices",
                  value: stats?.pendingInvoices ?? 0,
                  sub: `${stats?.overdueInvoices ?? 0} overdue`,
                  icon: AlertCircle,
                  color: "text-amber-400",
                },
                {
                  label: "Storage / DB",
                  value: "Healthy",
                  sub: "All systems operational",
                  icon: Database,
                  color: "text-primary",
                },
              ].map((item) => (
                <div
                  key={item.label}
                  className="flex items-center gap-3 rounded-lg border border-border bg-background/50 px-3 py-2.5 hover:bg-card transition-colors"
                >
                  <div
                    className={`h-8 w-8 rounded-lg bg-current/10 flex items-center justify-center shrink-0`}
                    style={{ backgroundColor: "oklch(0.14 0.025 264)" }}
                  >
                    <item.icon size={14} className={item.color} />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-xs text-muted-foreground">{item.label}</p>
                    <p className="text-sm font-semibold text-foreground truncate">
                      {typeof item.value === "number" ? item.value.toLocaleString() : item.value}
                    </p>
                  </div>
                  <p className="text-[10px] text-muted-foreground text-right shrink-0">{item.sub}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </motion.div>
    </div>
  );
}

export default function DashboardPage() {
  return (
    <>
      <Unauthenticated>
        <div className="flex h-full items-center justify-center">
          <div className="text-center space-y-4">
            <h2 className="text-xl font-bold text-foreground">Sign in to continue</h2>
            <p className="text-sm text-muted-foreground">
              Access your operator portal by signing in
            </p>
            <SignInButton />
          </div>
        </div>
      </Unauthenticated>
      <AuthLoading>
        <div className="p-6 space-y-6">
          <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-3">
            {Array.from({ length: 6 }).map((_, i) => (
              <Skeleton key={i} className="h-28 w-full rounded-xl" />
            ))}
          </div>
          <Skeleton className="h-72 w-full rounded-xl" />
        </div>
      </AuthLoading>
      <Authenticated>
        <DashboardInner />
      </Authenticated>
    </>
  );
}
