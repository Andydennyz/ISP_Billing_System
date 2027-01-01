import { Link } from "react-router-dom";
import { Authenticated, Unauthenticated, AuthLoading } from "convex/react";
import { SignInButton } from "@/components/ui/signin.tsx";
import { motion } from "motion/react";
import {
  Zap,
  Users,
  TrendingUp,
  Network,
  TicketCheck,
  MessageSquare,
  Shield,
  ArrowRight,
  Activity,
  Check,
} from "lucide-react";
import { Button } from "@/components/ui/button.tsx";
import DashboardPreview from "./_components/dashboard-preview.tsx";

const features = [
  {
    icon: Users,
    title: "Subscriber Management",
    description: "Manage PPPoE, Hotspot, and Static subscribers with full billing automation.",
    color: "text-cyan-300",
    bg: "bg-cyan-400/10 border-cyan-300/20",
  },
  {
    icon: TrendingUp,
    title: "Financial Reporting",
    description: "Real-time revenue dashboards, invoice generation, and payment tracking.",
    color: "text-emerald-300",
    bg: "bg-emerald-400/10 border-emerald-300/20",
  },
  {
    icon: Network,
    title: "Network Monitoring",
    description: "Monitor all devices, bandwidth usage, and uptime from one place.",
    color: "text-sky-300",
    bg: "bg-sky-400/10 border-sky-300/20",
  },
  {
    icon: MessageSquare,
    title: "SMS Automation",
    description: "Automated payment reminders, invoices, and bulk messaging campaigns.",
    color: "text-indigo-300",
    bg: "bg-indigo-400/10 border-indigo-300/20",
  },
  {
    icon: TicketCheck,
    title: "Support Tickets",
    description: "Full helpdesk system with SLA tracking and subscriber self-service.",
    color: "text-violet-300",
    bg: "bg-violet-400/10 border-violet-300/20",
  },
  {
    icon: Shield,
    title: "Role-Based Access",
    description: "Admin, staff and operator roles with granular permission controls.",
    color: "text-amber-300",
    bg: "bg-amber-400/10 border-amber-300/20",
  },
];

const stats = [
  { value: "99.9%", label: "Uptime SLA" },
  { value: "< 1s", label: "Real-time Updates" },
  { value: "M-Pesa", label: "Payment Support" },
  { value: "24/7", label: "System Monitoring" },
];

export default function Index() {
  return (
    <div className="landing-shell min-h-screen overflow-hidden bg-background">
      <div className="landing-grid" aria-hidden="true" />
      <div className="landing-aurora landing-aurora--cyan" aria-hidden="true" />
      <div className="landing-aurora landing-aurora--violet" aria-hidden="true" />

      <nav className="landing-nav">
        <Link to="/" className="flex items-center gap-3" aria-label="ISP Billing home">
          <span className="landing-logo"><Zap size={18} /></span>
          <span>
            <span className="block text-sm font-bold tracking-wide text-foreground">ISP Billing</span>
            <span className="block text-[9px] font-semibold uppercase tracking-[0.2em] text-primary">Network console</span>
          </span>
        </Link>
        <div className="flex items-center gap-3 sm:gap-5">
          <Link to="/portal" className="text-sm text-muted-foreground transition-colors hover:text-foreground">
            Client Portal
          </Link>
          <AuthLoading>
            <div className="h-9 w-24 animate-pulse rounded-full bg-card" />
          </AuthLoading>
          <Unauthenticated>
            <SignInButton size="sm" className="rounded-full px-4" />
          </Unauthenticated>
          <Authenticated>
            <Button asChild size="sm" className="gap-2 rounded-full px-4 shadow-[0_0_24px_rgba(45,211,239,0.2)]">
              <Link to="/dashboard">
                Dashboard <ArrowRight size={14} />
              </Link>
            </Button>
          </Authenticated>
        </div>
      </nav>

      <main>
        <section className="landing-hero">
          <motion.div
            initial={{ opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}
            className="landing-copy"
          >
            <div className="landing-eyebrow">
              <span className="landing-eyebrow-icon"><Activity size={13} /></span>
              ISP &amp; NETWORK OPERATOR PLATFORM
            </div>
            <h1 className="landing-title">
              Run your network.
              <span>Own every detail.</span>
            </h1>
            <p className="landing-description">
              Subscriber billing, network monitoring, M-Pesa payments, and customer support —
              all connected in one clear view.
            </p>
            <div className="landing-actions">
              <Unauthenticated>
                  <SignInButton
                    size="lg"
                    className="gap-2 rounded-full px-6 shadow-[0_0_28px_rgba(45,211,239,0.22)]"
                  />
              </Unauthenticated>
              <Authenticated>
                <Button asChild size="lg" className="gap-2 rounded-full px-6 shadow-[0_0_28px_rgba(45,211,239,0.22)]">
                  <Link to="/dashboard">
                    Open Dashboard <ArrowRight size={16} />
                  </Link>
                </Button>
              </Authenticated>
              <Button
                asChild
                variant="ghost"
                size="lg"
                className="gap-2 rounded-full text-muted-foreground hover:text-foreground"
              >
                <a href="#dashboard-preview">
                  Explore the dashboard <ArrowRight size={15} />
                </a>
              </Button>
            </div>
            <div className="landing-assurance">
              <span><Check size={14} /> Built for ISP operations</span>
              <span><Check size={14} /> Live network visibility</span>
              <span><Check size={14} /> Secure operator access</span>
            </div>
          </motion.div>

          <motion.div
            initial={{ opacity: 0, scale: 0.94, y: 18 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            transition={{ duration: 0.38, delay: 0.04, ease: [0.22, 1, 0.36, 1] }}
            className="landing-visual"
          >
            <DashboardPreview />
          </motion.div>
        </section>

        <motion.section
          initial={{ opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.28, delay: 0.08 }}
          className="landing-stats"
          aria-label="Platform highlights"
        >
          {stats.map((stat, index) => (
            <div key={stat.label} className="landing-stat">
              <span className="landing-stat-index">0{index + 1}</span>
              <p className="text-xl font-semibold tracking-tight text-foreground sm:text-2xl">{stat.value}</p>
              <p className="mt-1 text-xs text-muted-foreground">{stat.label}</p>
            </div>
          ))}
        </motion.section>

        <section className="landing-features">
          <div className="landing-section-heading">
            <p className="landing-section-kicker">ONE CONNECTED WORKSPACE</p>
            <h2>Every moving part, in sync.</h2>
            <p>Purpose-built tools for the people who keep the internet moving.</p>
          </div>
          <motion.div
            initial="hidden"
            whileInView="visible"
            viewport={{ once: true, amount: 0.15 }}
            variants={{
              hidden: {},
              visible: { transition: { staggerChildren: 0.035 } },
            }}
            className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3"
          >
            {features.map((feature) => (
              <motion.div
                key={feature.title}
                variants={{
                  hidden: { opacity: 0, y: 18 },
                  visible: { opacity: 1, y: 0 },
                }}
                transition={{ duration: 0.22 }}
                className="landing-feature-card"
              >
                <div className={`mb-5 inline-flex h-11 w-11 items-center justify-center rounded-xl border ${feature.bg}`}>
                  <feature.icon size={19} className={feature.color} />
                </div>
                <h3>{feature.title}</h3>
                <p>{feature.description}</p>
                <div className="landing-feature-arrow"><ArrowRight size={15} /></div>
              </motion.div>
            ))}
          </motion.div>
        </section>
      </main>

      <footer className="landing-footer">
        <div className="flex items-center gap-2">
          <span className="landing-footer-mark"><Zap size={12} /></span>
          <span>ISP Billing <span className="text-muted-foreground">· Built for the backbone</span></span>
        </div>
        <span>&copy; {new Date().getFullYear()} ISP Billing System</span>
      </footer>
    </div>
  );
}
