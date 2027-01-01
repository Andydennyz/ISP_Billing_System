import { lazy, type ComponentType, type LazyExoticComponent } from "react";

type PageModule = { default: ComponentType };
type LazyPage = LazyExoticComponent<ComponentType> & {
  preload: () => Promise<PageModule>;
};

function createLazyPage(loader: () => Promise<PageModule>): LazyPage {
  let pagePromise: Promise<PageModule> | undefined;
  const load = () => (pagePromise ??= loader());
  return Object.assign(lazy(load), { preload: load });
}

export const pages = {
  authCallback: createLazyPage(() => import("@/pages/auth/Callback.tsx")),
  index: createLazyPage(() => import("@/pages/Index.tsx")),
  notFound: createLazyPage(() => import("@/pages/NotFound.tsx")),
  dashboard: createLazyPage(() => import("@/pages/dashboard/page.tsx")),
  subscribers: createLazyPage(() => import("@/pages/subscribers/page.tsx")),
  network: createLazyPage(() => import("@/pages/network/page.tsx")),
  packages: createLazyPage(() => import("@/pages/packages/page.tsx")),
  financials: createLazyPage(() => import("@/pages/financials/page.tsx")),
  transactions: createLazyPage(() => import("@/pages/transactions/page.tsx")),
  billing: createLazyPage(() => import("@/pages/billing/page.tsx")),
  tickets: createLazyPage(() => import("@/pages/tickets/page.tsx")),
  smsReports: createLazyPage(() => import("@/pages/sms-reports/page.tsx")),
  settings: createLazyPage(() => import("@/pages/settings/page.tsx")),
  onboarding: createLazyPage(() => import("@/pages/onboarding/page.tsx")),
  whatsNew: createLazyPage(() => import("@/pages/whats-new/page.tsx")),
  featureRequests: createLazyPage(() => import("@/pages/feature-requests/page.tsx")),
  reports: createLazyPage(() => import("@/pages/reports/page.tsx")),
  routers: createLazyPage(() => import("@/pages/routers/page.tsx")),
  sessions: createLazyPage(() => import("@/pages/sessions/page.tsx")),
  radiusLogs: createLazyPage(() => import("@/pages/radius-logs/page.tsx")),
  portal: createLazyPage(() => import("@/pages/portal/page.tsx")),
};

const pagesByPath: Record<string, LazyPage> = {
  "/dashboard": pages.dashboard,
  "/subscribers": pages.subscribers,
  "/network": pages.network,
  "/packages": pages.packages,
  "/financials": pages.financials,
  "/transactions": pages.transactions,
  "/billing": pages.billing,
  "/tickets": pages.tickets,
  "/sms-reports": pages.smsReports,
  "/settings": pages.settings,
  "/onboarding": pages.onboarding,
  "/whats-new": pages.whatsNew,
  "/feature-requests": pages.featureRequests,
  "/reports": pages.reports,
  "/routers": pages.routers,
  "/sessions": pages.sessions,
  "/radius-logs": pages.radiusLogs,
  "/portal": pages.portal,
};

export function preloadPage(path: string): Promise<void> {
  const page = pagesByPath[path];
  return page ? page.preload().then(() => undefined) : Promise.resolve();
}
