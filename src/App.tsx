import { BrowserRouter, Route, Routes } from "react-router-dom";
import { Suspense, type ReactNode } from "react";
import { DefaultProviders } from "./components/providers/default.tsx";
import AppLayout from "./components/layout/app-layout.tsx";
import { pages } from "./lib/lazy-pages.tsx";
import { Spinner } from "./components/ui/spinner.tsx";

function loadPage(element: ReactNode) {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-[40vh] items-center justify-center" aria-live="polite">
          <Spinner className="size-6" />
        </div>
      }
    >
      {element}
    </Suspense>
  );
}

export default function App() {
  return (
    <DefaultProviders>
      <BrowserRouter>
        <Routes>
          {/* Auth callback — outside layout */}
          <Route path="/auth/callback" element={loadPage(<pages.authCallback />)} />

          {/* Landing page — outside layout */}
          <Route path="/" element={loadPage(<pages.index />)} />

          {/* Subscriber-facing portal — uses its own layout and permissions */}
          <Route path="/portal" element={loadPage(<pages.portal />)} />

          {/* App layout — all dashboard routes */}
          <Route element={<AppLayout />}>
            <Route path="/dashboard" element={loadPage(<pages.dashboard />)} />
            <Route path="/subscribers" element={loadPage(<pages.subscribers />)} />
            <Route path="/network" element={loadPage(<pages.network />)} />
            <Route path="/packages" element={loadPage(<pages.packages />)} />
            <Route path="/financials" element={loadPage(<pages.financials />)} />
            <Route path="/transactions" element={loadPage(<pages.transactions />)} />
            <Route path="/billing" element={loadPage(<pages.billing />)} />
            <Route path="/tickets" element={loadPage(<pages.tickets />)} />
            <Route path="/sms-reports" element={loadPage(<pages.smsReports />)} />
            <Route path="/settings" element={loadPage(<pages.settings />)} />
            <Route path="/onboarding" element={loadPage(<pages.onboarding />)} />
            <Route path="/whats-new" element={loadPage(<pages.whatsNew />)} />
            <Route path="/feature-requests" element={loadPage(<pages.featureRequests />)} />
            <Route path="/reports" element={loadPage(<pages.reports />)} />
            <Route path="/routers" element={loadPage(<pages.routers />)} />
            <Route path="/sessions" element={loadPage(<pages.sessions />)} />
            <Route path="/radius-logs" element={loadPage(<pages.radiusLogs />)} />
          </Route>

          {/* 404 */}
          <Route path="*" element={loadPage(<pages.notFound />)} />
        </Routes>
      </BrowserRouter>
    </DefaultProviders>
  );
}
